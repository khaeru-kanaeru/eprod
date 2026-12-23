import { KeyboardEvent, RefObject, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { todayIso } from '../utils/bei';

export type DateFieldKey = 'dwgReceived' | 'orderDate' | 'etdBei' | 'etaBee';

export interface DateFieldMeta {
  key: string;
  label: string;
  purpose: string;
  colorDot: string;
  bannerGradient: string;
  cardBorderClass: string;
  ringClass: string;
  dayBgClass: string;
}

export const DATE_FIELDS: Array<DateFieldMeta & { key: DateFieldKey }> = [
  {
    key: 'dwgReceived',
    label: 'Dwg Received',
    purpose: 'Drawing masuk customer',
    colorDot: 'bg-sky-500',
    bannerGradient: 'bg-gradient-to-r from-[#0369A1] via-[#0284C7] to-[#0EA5E9] text-white',
    cardBorderClass: 'border-sky-300',
    ringClass: 'focus-within:border-sky-600 focus-within:ring-2 focus-within:ring-sky-500/25',
    dayBgClass: 'bg-sky-600 text-white hover:bg-sky-700',
  },
  {
    key: 'orderDate',
    label: 'Order Date',
    purpose: 'Tanggal order / mulai antri',
    colorDot: 'bg-orange-500',
    bannerGradient: 'bg-gradient-to-r from-[#C2410C] via-[#EA580C] to-[#F97316] text-white',
    cardBorderClass: 'border-orange-300',
    ringClass: 'focus-within:border-orange-600 focus-within:ring-2 focus-within:ring-orange-500/25',
    dayBgClass: 'bg-orange-600 text-white hover:bg-orange-700',
  },
  {
    key: 'etdBei',
    label: 'ETD BEI',
    purpose: 'Estimasi kirim dari BEI',
    colorDot: 'bg-indigo-500',
    bannerGradient: 'bg-gradient-to-r from-[#3730A3] via-[#4338CA] to-[#6366F1] text-white',
    cardBorderClass: 'border-indigo-300',
    ringClass: 'focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-500/25',
    dayBgClass: 'bg-indigo-600 text-white hover:bg-indigo-700',
  },
  {
    key: 'etaBee',
    label: 'ETA BEE',
    purpose: 'Estimasi tiba di BEE',
    colorDot: 'bg-emerald-500',
    bannerGradient: 'bg-gradient-to-r from-[#065F46] via-[#059669] to-[#10B981] text-white',
    cardBorderClass: 'border-emerald-300',
    ringClass: 'focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/25',
    dayBgClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
  },
];

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAYS_SHORT_ID = ['M', 'S', 'S', 'R', 'K', 'J', 'S'];

function toIso(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface InlineMonthCalendarProps {
  meta: DateFieldMeta;
  value: string;
  onChange: (iso: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  onEnterNext: () => void;
  enterLabel?: string;
  compact?: boolean;
}

export function InlineMonthCalendar({
  meta,
  value,
  onChange,
  inputRef,
  onEnterNext,
  enterLabel = 'Enter ↵',
  compact = false,
}: InlineMonthCalendarProps) {
  const today = useMemo(() => todayIso(), []);
  const now = useMemo(() => new Date(), []);

  const [viewYear, setViewYear] = useState(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return Number(value.slice(0, 4));
    }
    return now.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return Number(value.slice(5, 7)) - 1;
    }
    return now.getMonth();
  });

  useEffect(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const y = Number(value.slice(0, 4));
      const m = Number(value.slice(5, 7)) - 1;
      if (Number.isFinite(y) && Number.isFinite(m) && m >= 0 && m <= 11) {
        setViewYear(y);
        setViewMonth(m);
      }
    }
  }, [value]);

  const yearOptions = useMemo(() => {
    const base = now.getFullYear();
    const list: number[] = [];
    for (let y = base - 2; y <= base + 3; y += 1) {
      list.push(y);
    }
    return list;
  }, [now]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{
      iso: string;
      day: number;
      inMonth: boolean;
    }> = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i -= 1) {
      const d = prevMonthDays - i;
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      cells.push({ iso: toIso(y, m, d), day: d, inMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d, inMonth: true });
    }

    const trailing = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trailing; d += 1) {
      const m = viewMonth === 11 ? 0 : viewMonth + 1;
      const y = viewMonth === 11 ? viewYear + 1 : viewYear;
      cells.push({ iso: toIso(y, m, d), day: d, inMonth: false });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      onEnterNext();
    }
  };

  return (
    <div
      className={`bg-white border ${meta.cardBorderClass} rounded-xl overflow-hidden shadow-xs transition-shadow ${meta.ringClass}`}
    >
      {/* Prominent High-Contrast Colored Title Banner */}
      <label
        htmlFor={`npd-${meta.key}`}
        className={`block cursor-pointer ${meta.bannerGradient} ${
          compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider leading-tight">
            {meta.label}
          </span>
          <span className="text-[9.5px] font-semibold text-white/90 truncate">
            {meta.purpose}
          </span>
        </div>
      </label>

      {/* Dedicated Unclipped Date Input Strip */}
      <div
        className={`bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-1.5 ${
          compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
        }`}
      >
        <input
          ref={inputRef}
          id={`npd-${meta.key}`}
          type="text"
          placeholder="YYYY-MM-DD"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className={`flex-1 min-w-0 px-2 font-mono-tabular font-extrabold text-slate-900 bg-white border border-slate-300 rounded-md outline-none focus:border-slate-500 ${
            compact ? 'py-0.5 text-[11px]' : 'py-1 text-xs'
          }`}
        />
        <kbd className="px-1.5 py-1 text-[9.5px] font-mono-tabular font-bold text-slate-500 bg-white border border-slate-200 rounded leading-none shrink-0">
          {enterLabel}
        </kbd>
      </div>

      {/* Calendar Body */}
      <div className={compact ? 'p-1.5 space-y-1' : 'p-2 space-y-1.5'}>
        {/* Month / Year Controls */}
        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            tabIndex={-1}
            onClick={handlePrevMonth}
            aria-label={`Bulan sebelumnya untuk ${meta.label}`}
            className="p-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <ChevronLeft className="w-3 h-3" />
          </button>

          <div className="flex items-center gap-1">
            <select
              tabIndex={-1}
              aria-label={`Pilih bulan ${meta.label}`}
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="h-6 px-1 rounded border border-slate-200 bg-white text-[10.5px] font-bold text-slate-800 outline-none cursor-pointer"
            >
              {MONTHS_SHORT_ID.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
            <select
              tabIndex={-1}
              aria-label={`Pilih tahun ${meta.label}`}
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              className="h-6 px-1 rounded border border-slate-200 bg-white text-[10.5px] font-bold font-mono-tabular text-slate-800 outline-none cursor-pointer"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            tabIndex={-1}
            onClick={handleNextMonth}
            aria-label={`Bulan berikutnya untuk ${meta.label}`}
            className="p-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-0.5 text-center">
          {WEEKDAYS_SHORT_ID.map((d, idx) => (
            <div
              key={`${meta.key}-wd-${idx}`}
              className={`text-[9px] font-extrabold ${
                idx === 0 ? 'text-red-500' : 'text-slate-400'
              }`}
            >
              {d}
            </div>
          ))}
        </div>

        {/* Day Grid */}
        <div className="grid grid-cols-7 gap-0.5">
          {calendarCells.map((cell) => {
            const isSelected = cell.iso === value;
            const isToday = cell.iso === today;
            return (
              <button
                key={cell.iso}
                type="button"
                tabIndex={-1}
                onClick={() => onChange(cell.iso)}
                title={`${meta.label}: ${cell.iso}`}
                className={`${
                  compact ? 'h-5 text-[9.5px]' : 'h-6 text-[10px]'
                } rounded font-mono-tabular font-bold transition-colors cursor-pointer flex items-center justify-center ${
                  isSelected
                    ? meta.dayBgClass
                    : isToday
                      ? 'bg-orange-50 text-orange-700 ring-1 ring-orange-300 hover:bg-orange-100'
                      : cell.inMonth
                        ? 'text-slate-700 hover:bg-slate-100'
                        : 'text-slate-300 hover:bg-slate-50'
                }`}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        {/* Mini footer */}
        <div
          className={`flex items-center justify-between border-t border-slate-100 ${
            compact ? 'pt-0.5 text-[9px]' : 'pt-1 text-[9.5px]'
          }`}
        >
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setViewYear(now.getFullYear());
              setViewMonth(now.getMonth());
              onChange(today);
            }}
            className="text-slate-600 hover:text-orange-700 font-bold cursor-pointer"
          >
            Hari Ini
          </button>
          {value ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onChange('')}
              className="text-slate-400 hover:text-red-600 font-semibold cursor-pointer"
            >
              Kosongkan
            </button>
          ) : (
            <span className="text-slate-400">Belum dipilih</span>
          )}
        </div>
      </div>
    </div>
  );
}
