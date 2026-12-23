import { KeyboardEvent, RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SuggestOption } from '../utils/beiCatalog';

interface CascadingSuggestInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SuggestOption[];
  placeholder?: string;
  required?: boolean;
  mono?: boolean;
  numeric?: boolean;
  uppercaseOnPick?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
  onEnterNext: () => void;
  hintCount?: number;
}

export function CascadingSuggestInput({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  required = false,
  mono = false,
  numeric = false,
  uppercaseOnPick = false,
  inputRef,
  onEnterNext,
  hintCount,
}: CascadingSuggestInputProps) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const visibleOptions = useMemo(() => options.slice(0, 40), [options]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHighlightIdx(-1);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const pickOption = (val: string) => {
    onChange(uppercaseOnPick ? val.toUpperCase() : val);
    setOpen(false);
    setHighlightIdx(-1);
    window.setTimeout(() => onEnterNext(), 0);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIdx(visibleOptions.length > 0 ? 0 : -1);
      } else if (visibleOptions.length > 0) {
        setHighlightIdx((idx) => (idx + 1) % visibleOptions.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && visibleOptions.length > 0) {
        setHighlightIdx((idx) => (idx <= 0 ? visibleOptions.length - 1 : idx - 1));
      }
      return;
    }

    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setHighlightIdx(-1);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (open && highlightIdx >= 0 && highlightIdx < visibleOptions.length) {
        pickOption(visibleOptions[highlightIdx].value);
      } else {
        setOpen(false);
        setHighlightIdx(-1);
        onEnterNext();
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
          <span>
            {label} {required && <span className="text-red-600">*</span>}
          </span>
          {typeof hintCount === 'number' && hintCount > 0 && (
            <span className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 border border-slate-200/80">
              {hintCount}
            </span>
          )}
        </label>
        <span className="inline-flex items-center gap-1 text-[0.65rem] font-medium text-slate-400 shrink-0">
          <kbd className="px-1 py-0.5 font-mono-tabular font-semibold text-slate-500 bg-slate-100 border border-slate-200 rounded leading-none">
            Enter ↵
          </kbd>
          <span>Lanjut</span>
        </span>
      </div>

      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode={numeric ? 'numeric' : undefined}
          required={required}
          value={value}
          onChange={(e) => {
            const raw = e.target.value;
            onChange(numeric ? raw.replace(/[^0-9]/g, '') : raw);
            setOpen(true);
            setHighlightIdx(-1);
          }}
          onFocus={() => {
            if (visibleOptions.length > 0) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          className={`w-full pr-7 pl-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/20 transition-shadow ${
            mono || numeric ? 'font-mono-tabular' : ''
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            setOpen((prev) => !prev);
            inputRef?.current?.focus();
          }}
          aria-label={`Tampilkan pilihan ${label}`}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto py-1 divide-y divide-slate-50"
        >
          {visibleOptions.length === 0 ? (
            <li className="px-3 py-2 text-[11px] text-slate-400 italic">
              Tidak ada saran cocok — tekan Enter untuk lanjut dengan nilai baru
            </li>
          ) : (
            visibleOptions.map((opt, idx) => {
              const active = idx === highlightIdx;
              return (
                <li key={opt.value} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickOption(opt.value);
                    }}
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                      active ? 'bg-orange-50 text-orange-900 font-bold' : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`truncate ${mono || numeric ? 'font-mono-tabular' : ''}`}>
                      {opt.value}
                    </span>
                    <span className="font-mono-tabular text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                      {opt.count}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
