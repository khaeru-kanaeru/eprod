import { useEffect, useRef, useState } from 'react';
import { Check, Flower2, Moon, Sun } from 'lucide-react';
import { APP_THEMES, AppTheme } from '../utils/theme';

interface ThemeSwitcherProps {
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  compact?: boolean;
}

export function ThemeSwitcher({
  theme,
  onChangeTheme,
  compact = false,
}: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const currentMeta = APP_THEMES.find((t) => t.id === theme) || APP_THEMES[0];

  const renderIcon = (id: AppTheme, className = 'w-3.5 h-3.5 shrink-0') => {
    if (id === 'dark') return <Moon className={className} />;
    if (id === 'strawberry-matcha') return <Flower2 className={className} />;
    return <Sun className={className} />;
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Pilih tema tampilan (aktif: ${currentMeta.label})`}
        title={`Tema: ${currentMeta.label}`}
        className={`h-8 ${
          compact ? 'px-2' : 'px-2.5'
        } text-xs font-semibold rounded-lg border border-[#D8E2F0] bg-white text-[#3B4B68] hover:bg-[#EEF3FA] hover:text-[#0B162C] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0`}
      >
        {renderIcon(theme)}
        {!compact && <span className="hidden md:inline">{currentMeta.shortLabel}</span>}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Pilihan Tema Tampilan"
          className="absolute right-0 mt-1.5 w-60 rounded-xl border border-[#D8E2F0] bg-white shadow-xl py-1.5 z-[90] animate-modal-enter"
        >
          <div className="px-3 py-1.5 border-b border-[#E6EDF7]">
            <div className="text-[0.68rem] font-extrabold uppercase tracking-wider text-[#64748B]">
              Tema Tampilan
            </div>
          </div>

          <div className="p-1.5 space-y-0.5">
            {APP_THEMES.map((item) => {
              const isSelected = item.id === theme;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    onChangeTheme(item.id);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#EFF6FF] text-[#0B162C]'
                      : 'text-[#3B4B68] hover:bg-[#F8FAFD] hover:text-[#0B162C]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 ${
                        isSelected
                          ? 'bg-[#1D6BFF] border-[#1D6BFF] text-white'
                          : 'bg-[#F8FAFD] border-[#D8E2F0] text-[#3B4B68]'
                      }`}
                    >
                      {renderIcon(item.id, 'w-3.5 h-3.5')}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate">{item.label}</div>
                      <div className="text-[0.68rem] text-[#64748B] leading-tight truncate mt-0.5">
                        {item.description}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center -space-x-1" aria-hidden="true">
                      {item.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-3 h-3 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
