import React, { forwardRef, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';

interface HistoryFilterInputProps {
  id: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: string[];
  maxLength?: number;
  required?: boolean;
  mono?: boolean;
  onAfterSelect?: () => void;
}

export const HistoryFilterInput = forwardRef<HTMLInputElement, HistoryFilterInputProps>(
  function HistoryFilterInput(
    {
      id,
      value,
      onChange,
      options,
      maxLength = 60,
      required = false,
      mono = false,
      onAfterSelect,
    },
    forwardedRef
  ) {
    const [open, setOpen] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const listboxId = useId();

    const uniqueOptions = useMemo(() => {
      const seen = new Set<string>();
      const cleaned: string[] = [];
      for (const opt of options) {
        const trimmed = opt.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cleaned.push(trimmed);
      }
      return cleaned;
    }, [options]);

    const trimmedQuery = value.trim().toLowerCase();

    // Filtered dropdown: only match against non-empty query while user is actively typing
    const filteredOptions = useMemo(() => {
      if (!trimmedQuery) return [];
      const matches = uniqueOptions.filter((opt) => opt.toLowerCase().includes(trimmedQuery));
      if (matches.length === 1 && matches[0].toLowerCase() === trimmedQuery) {
        return [];
      }
      return matches;
    }, [uniqueOptions, trimmedQuery]);

    const shouldShowDropdown = open && trimmedQuery.length > 0 && filteredOptions.length > 0;
    const safeHighlightedIndex =
      filteredOptions.length === 0
        ? -1
        : Math.max(0, Math.min(highlightedIndex, filteredOptions.length - 1));

    useEffect(() => {
      if (!shouldShowDropdown || safeHighlightedIndex < 0) return;
      optionRefs.current[safeHighlightedIndex]?.scrollIntoView({ block: 'nearest' });
    }, [shouldShowDropdown, safeHighlightedIndex]);

    useEffect(() => {
      if (!open) return;
      const handleOutsideMouseDown = (e: MouseEvent) => {
        if (!containerRef.current?.contains(e.target as Node)) {
          setOpen(false);
          setHighlightedIndex(0);
        }
      };
      document.addEventListener('mousedown', handleOutsideMouseDown);
      return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
    }, [open]);

    const selectOption = (opt: string) => {
      onChange(opt);
      setOpen(false);
      setHighlightedIndex(0);
      if (onAfterSelect) {
        window.setTimeout(() => {
          onAfterSelect();
        }, 0);
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        if (shouldShowDropdown && safeHighlightedIndex >= 0 && filteredOptions[safeHighlightedIndex]) {
          e.preventDefault();
          e.stopPropagation();
          selectOption(filteredOptions[safeHighlightedIndex]);
          return;
        }
        if (onAfterSelect) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          setHighlightedIndex(0);
          window.setTimeout(() => {
            onAfterSelect();
          }, 0);
          return;
        }
      }

      if (!shouldShowDropdown) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < 0 || prev >= filteredOptions.length - 1 ? 0 : prev + 1
        );
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev <= 0 ? filteredOptions.length - 1 : prev - 1
        );
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        setOpen(false);
        setHighlightedIndex(0);
      }
    };

    return (
      <div ref={containerRef} className="relative">
        <input
          ref={forwardedRef}
          id={id}
          type="text"
          value={value}
          onChange={(e) => {
            const nextVal = e.target.value;
            onChange(nextVal);
            setOpen(nextVal.trim().length > 0);
            setHighlightedIndex(0);
          }}
          onBlur={() => {
            setOpen(false);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          maxLength={maxLength}
          required={required}
          autoComplete="off"
          role="combobox"
          aria-expanded={shouldShowDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            shouldShowDropdown && safeHighlightedIndex >= 0
              ? `${listboxId}-opt-${safeHighlightedIndex}`
              : undefined
          }
          className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-600/20 ${
            mono ? 'font-mono-tabular' : ''
          }`}
        />

        {shouldShowDropdown && (
          <div
            id={listboxId}
            role="listbox"
            className="absolute left-0 right-0 top-full mt-1 z-50 bg-white/98 backdrop-blur-md border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto py-1"
          >
            {filteredOptions.map((opt, idx) => {
              const isExactMatch = opt.toLowerCase() === trimmedQuery;
              const isHighlighted = idx === safeHighlightedIndex;
              return (
                <button
                  key={opt}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectOption(opt);
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    mono ? 'font-mono-tabular' : ''
                  } ${
                    isHighlighted
                      ? 'bg-orange-100/90 text-orange-950 font-semibold'
                      : isExactMatch
                        ? 'bg-emerald-50/70 text-emerald-900 font-semibold'
                        : 'text-slate-700 hover:bg-orange-50/70'
                  }`}
                >
                  <span className="truncate">{opt}</span>
                  {isExactMatch && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);
