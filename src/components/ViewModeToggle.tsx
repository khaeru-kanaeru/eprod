import { Columns2, List } from 'lucide-react';

export type QueueViewMode = 'list' | 'grid';

interface ViewModeToggleProps {
  value: QueueViewMode;
  onChange: (next: QueueViewMode) => void;
}

export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Mode tampilan antrian"
      className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#EEF3FA] border border-[#D8E2F0] shrink-0"
    >
      <button
        type="button"
        onClick={() => onChange('list')}
        aria-pressed={value === 'list'}
        className={`h-8 px-3 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
          value === 'list'
            ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
            : 'text-[#3B4B68] hover:text-[#0B162C]'
        }`}
      >
        <List className="w-3.5 h-3.5" />
        List Queue
      </button>
      <button
        type="button"
        onClick={() => onChange('grid')}
        aria-pressed={value === 'grid'}
        className={`h-8 px-3 rounded-md text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
          value === 'grid'
            ? 'bg-white text-[#0B162C] shadow-sm border border-[#D8E2F0]'
            : 'text-[#3B4B68] hover:text-[#0B162C]'
        }`}
      >
        <Columns2 className="w-3.5 h-3.5" />
        Grid Open / Closed
      </button>
    </div>
  );
}
