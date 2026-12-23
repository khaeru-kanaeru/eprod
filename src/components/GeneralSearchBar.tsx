import React, { forwardRef } from 'react';
import { Search, X } from 'lucide-react';

interface GeneralSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  accent?: 'blue' | 'orange';
  resultHint?: string;
  shortcutHint?: string;
  onClear?: () => void;
  rightSlot?: React.ReactNode;
}

export const GeneralSearchBar = forwardRef<HTMLInputElement, GeneralSearchBarProps>(
  function GeneralSearchBar(
    {
      value,
      onChange,
      placeholder,
      ariaLabel = 'Pencarian umum',
      accent = 'blue',
      resultHint,
      shortcutHint,
      onClear,
      rightSlot,
    },
    ref
  ) {
    const focusRing =
      accent === 'orange'
        ? 'focus-within:border-[#EA580C] focus-within:ring-2 focus-within:ring-[#EA580C]/15'
        : 'focus-within:border-[#1D6BFF] focus-within:ring-2 focus-within:ring-[#1D6BFF]/15';

    const iconActive =
      accent === 'orange' ? 'text-[#EA580C]' : 'text-[#1D6BFF]';

    return (
      <div className="w-full shrink-0">
        <div
          className={`w-full h-11 sm:h-12 px-4 rounded-xl bg-white border border-[#D8E2F0] shadow-[0_2px_10px_rgba(11,22,44,0.04)] hover:border-[#94A3B8]/80 flex items-center gap-3 transition-all ${focusRing}`}
        >
          <Search
            className={`w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0 transition-colors ${
              value.trim() ? iconActive : 'text-[#64748B]'
            }`}
            aria-hidden="true"
          />

          <input
            ref={ref}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className="flex-1 min-w-0 h-full bg-transparent text-sm text-[#0B162C] placeholder:text-[#64748B] focus:outline-none"
          />

          {resultHint && (
            <span className="hidden md:inline font-mono-tabular text-[0.72rem] font-semibold text-[#64748B] whitespace-nowrap shrink-0">
              {resultHint}
            </span>
          )}

          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                onClear?.();
              }}
              aria-label="Hapus kata kunci pencarian"
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0B162C] hover:bg-[#EEF3FA] cursor-pointer transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {!value && shortcutHint && (
            <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[0.68rem] font-mono-tabular font-semibold text-[#64748B] bg-[#F8FAFD] border border-[#D8E2F0] rounded-md shrink-0">
              {shortcutHint}
            </kbd>
          )}

          {rightSlot && (
            <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-[#E6EDF7]">
              {rightSlot}
            </div>
          )}
        </div>
      </div>
    );
  }
);
