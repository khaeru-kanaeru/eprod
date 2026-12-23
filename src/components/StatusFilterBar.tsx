import React from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  HelpCircle,
  Layers,
  PauseCircle,
  XCircle,
} from 'lucide-react';

export type StatusFilterTone =
  | 'all'
  | 'open'
  | 'progress'
  | 'pending'
  | 'close'
  | 'info'
  | 'neutral';

export interface StatusFilterOption<T extends string = string> {
  value: T;
  label: string;
  count: number;
  tone: StatusFilterTone;
  icon?: React.ReactNode;
}

interface StatusFilterBarProps<T extends string> {
  options: readonly StatusFilterOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  compact?: boolean;
}

const TONE_STYLES: Record<
  StatusFilterTone,
  {
    activeBtn: string;
    activeCount: string;
    inactiveBtn: string;
    inactiveIcon: string;
    inactiveCount: string;
    defaultIcon: React.ReactNode;
  }
> = {
  all: {
    activeBtn:
      'bg-gradient-to-b from-[#17305C] to-[#0B162C] border-[#0B162C] text-white shadow-[0_2px_8px_-1px_rgba(11,22,44,0.38),inset_0_1px_0_rgba(255,255,255,0.16)]',
    activeCount: 'bg-white/18 text-[#93C5FD] border-white/20',
    inactiveBtn:
      'bg-white border-[#CFDCEE] text-[#1E3356] hover:border-[#0B162C]/45 hover:bg-[#F5F9FF]',
    inactiveIcon: 'text-[#3B5998]',
    inactiveCount: 'bg-[#EEF3FA] text-[#1E3356] border-[#D8E2F0]',
    defaultIcon: <Layers className="w-3.5 h-3.5 shrink-0" />,
  },
  open: {
    activeBtn:
      'bg-gradient-to-b from-[#FB923C] via-[#F97316] to-[#EA580C] border-[#C2410C] text-white shadow-[0_2px_8px_-1px_rgba(234,88,12,0.42),inset_0_1px_0_rgba(255,255,255,0.24)]',
    activeCount: 'bg-white/22 text-white border-white/25',
    inactiveBtn:
      'bg-white border-[#FED7AA] text-[#9A3412] hover:border-[#FB923C] hover:bg-[#FFF7ED]',
    inactiveIcon: 'text-[#EA580C]',
    inactiveCount: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]',
    defaultIcon: <Clock className="w-3.5 h-3.5 shrink-0" />,
  },
  progress: {
    activeBtn:
      'bg-gradient-to-b from-[#3B82F6] via-[#2563EB] to-[#1D6BFF] border-[#1D4ED8] text-white shadow-[0_2px_8px_-1px_rgba(29,107,255,0.42),inset_0_1px_0_rgba(255,255,255,0.24)]',
    activeCount: 'bg-white/22 text-white border-white/25',
    inactiveBtn:
      'bg-white border-[#BFDBFE] text-[#1E40AF] hover:border-[#60A5FA] hover:bg-[#EFF6FF]',
    inactiveIcon: 'text-[#1D6BFF]',
    inactiveCount: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
    defaultIcon: <Activity className="w-3.5 h-3.5 shrink-0" />,
  },
  pending: {
    activeBtn:
      'bg-gradient-to-b from-[#FBBF24] via-[#F59E0B] to-[#D97706] border-[#B45309] text-white shadow-[0_2px_8px_-1px_rgba(217,119,6,0.42),inset_0_1px_0_rgba(255,255,255,0.24)]',
    activeCount: 'bg-white/22 text-white border-white/25',
    inactiveBtn:
      'bg-white border-[#FDE68A] text-[#92400E] hover:border-[#FBBF24] hover:bg-[#FFFBEB]',
    inactiveIcon: 'text-[#D97706]',
    inactiveCount: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    defaultIcon: <PauseCircle className="w-3.5 h-3.5 shrink-0" />,
  },
  info: {
    activeBtn:
      'bg-gradient-to-b from-[#6366F1] via-[#4F46E5] to-[#4338CA] border-[#3730A3] text-white shadow-[0_2px_8px_-1px_rgba(79,70,229,0.4),inset_0_1px_0_rgba(255,255,255,0.24)]',
    activeCount: 'bg-white/22 text-white border-white/25',
    inactiveBtn:
      'bg-white border-[#C7D2FE] text-[#3730A3] hover:border-[#818CF8] hover:bg-[#EEF2FF]',
    inactiveIcon: 'text-[#4F46E5]',
    inactiveCount: 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]',
    defaultIcon: <HelpCircle className="w-3.5 h-3.5 shrink-0" />,
  },
  close: {
    activeBtn:
      'bg-gradient-to-b from-[#10B981] via-[#059669] to-[#047857] border-[#047857] text-white shadow-[0_2px_8px_-1px_rgba(5,150,105,0.4),inset_0_1px_0_rgba(255,255,255,0.24)]',
    activeCount: 'bg-white/22 text-white border-white/25',
    inactiveBtn:
      'bg-white border-[#A7F3D0] text-[#065F46] hover:border-[#34D399] hover:bg-[#ECFDF5]',
    inactiveIcon: 'text-[#059669]',
    inactiveCount: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    defaultIcon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
  },
  neutral: {
    activeBtn:
      'bg-gradient-to-b from-[#64748B] to-[#475569] border-[#334155] text-white shadow-[0_2px_8px_-1px_rgba(51,65,85,0.35),inset_0_1px_0_rgba(255,255,255,0.2)]',
    activeCount: 'bg-white/20 text-white border-white/25',
    inactiveBtn:
      'bg-white border-[#CBD5E1] text-[#475569] hover:border-[#94A3B8] hover:bg-[#F8FAFC]',
    inactiveIcon: 'text-[#64748B]',
    inactiveCount: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
    defaultIcon: <XCircle className="w-3.5 h-3.5 shrink-0" />,
  },
};

export function StatusFilterBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Filter Status',
  compact = false,
}: StatusFilterBarProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#E8EFFA] border border-[#C8D7EC] shadow-[inset_0_1px_2px_rgba(11,22,44,0.08)] overflow-x-auto max-w-full"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        const style = TONE_STYLES[opt.tone];
        const iconNode = opt.icon !== undefined ? opt.icon : style.defaultIcon;

        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`${
              compact ? 'h-7 px-2.5 text-[0.72rem]' : 'h-8 px-3 text-xs'
            } font-bold rounded-lg border cursor-pointer inline-flex items-center gap-1.5 transition-all duration-150 whitespace-nowrap shrink-0 ${
              active
                ? style.activeBtn
                : `${style.inactiveBtn} shadow-[0_1px_2px_rgba(11,22,44,0.05)]`
            }`}
          >
            {iconNode && (
              <span className={active ? 'text-white/95' : style.inactiveIcon} aria-hidden="true">
                {iconNode}
              </span>
            )}
            <span>{opt.label}</span>
            <span
              className={`font-mono-tabular text-[0.68rem] font-extrabold px-1.5 py-0.5 rounded-md border leading-none ${
                active ? style.activeCount : style.inactiveCount
              }`}
            >
              {opt.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
