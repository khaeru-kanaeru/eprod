import React, { useEffect, useRef, useState } from 'react';
import { MoreVertical } from 'lucide-react';

export interface KebabMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export interface KebabMenuGroup {
  title: string;
  items: KebabMenuItem[];
}

interface KebabMenuProps {
  groups: KebabMenuGroup[];
  ariaLabel?: string;
  align?: 'left' | 'right';
  variant?: 'light' | 'dark';
  buttonClassName?: string;
  stopPropagation?: boolean;
}

export function KebabMenu({
  groups,
  ariaLabel = 'Menu aksi lainnya',
  align = 'right',
  variant = 'light',
  buttonClassName = '',
  stopPropagation = false,
}: KebabMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const nonEmptyGroups = groups.filter((g) => g.items.length > 0);
  if (nonEmptyGroups.length === 0) return null;

  const triggerVariantClass =
    variant === 'dark'
      ? open
        ? 'bg-slate-800 text-white border-slate-600'
        : 'bg-slate-900/90 text-slate-300 border-slate-700/90 hover:text-white hover:bg-slate-800 hover:border-slate-600'
      : open
        ? 'bg-slate-100 text-slate-900 border-slate-200'
        : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-100 hover:border-slate-200';

  return (
    <div
      ref={containerRef}
      className="relative inline-flex"
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
    >
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`p-1.5 rounded-lg border cursor-pointer transition-colors inline-flex items-center justify-center ${triggerVariantClass} ${buttonClassName}`}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute top-full mt-1.5 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-50 py-1.5 animate-modal-enter ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {nonEmptyGroups.map((group, gIdx) => (
            <div
              key={group.title}
              className={gIdx > 0 ? 'mt-1 pt-1 border-t border-slate-100' : ''}
            >
              <div className="px-3 py-1 text-[0.68rem] font-bold text-slate-400 tracking-wide">
                {group.title}
              </div>
              <div className="px-1.5 space-y-0.5">
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={(e) => {
                      if (stopPropagation) e.stopPropagation();
                      setOpen(false);
                      item.onClick();
                    }}
                    className={`w-full px-2.5 py-2 text-left text-xs font-semibold rounded-lg flex items-center gap-2.5 cursor-pointer transition-colors disabled:opacity-45 ${
                      item.danger
                        ? 'text-red-700 hover:bg-red-50'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
