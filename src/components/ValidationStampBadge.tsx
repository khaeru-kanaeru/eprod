interface ValidationStampBadgeProps {
  variant: 'solved' | 'need_info';
  size?: 'stamp' | 'list';
  inverted?: boolean;
  className?: string;
}

export function ValidationStampBadge({
  variant,
  size = 'stamp',
  inverted = false,
  className = '',
}: ValidationStampBadgeProps) {
  const isSolved = variant === 'solved';

  if (size === 'list') {
    if (isSolved) {
      return (
        <span
          title="Status: Solved"
          className={`inline-flex items-center justify-center w-11 h-11 rounded-full border-2 border-emerald-600/90 p-0.5 ${
            inverted ? 'bg-white/95 shadow-xs' : 'bg-emerald-50/45'
          } -rotate-12 select-none shrink-0 ${className}`}
        >
          <span className="w-full h-full rounded-full border border-dashed border-emerald-600/80 flex flex-col items-center justify-center text-emerald-700">
            <span className="w-8 py-[1.5px] border-y border-emerald-600/75 text-center text-[0.48rem] font-black uppercase tracking-wider leading-none">
              SOLVED
            </span>
          </span>
        </span>
      );
    }

    return (
      <span
        title="Status: Perlu Info Lanjutan"
        className={`inline-flex items-center justify-center rounded-[3px] border-2 border-amber-600/90 p-[1.5px] ${
          inverted ? 'bg-white/95 shadow-xs' : 'bg-amber-50/45'
        } -rotate-3 select-none shrink-0 ${className}`}
      >
        <span className="rounded-[2px] border border-dashed border-amber-600/80 px-1.5 py-0.5 flex items-center justify-center">
          <span className="text-[0.55rem] font-black uppercase tracking-wider text-amber-800 leading-none whitespace-nowrap">
            PERLU INFO
          </span>
        </span>
      </span>
    );
  }

  // Full wet-stamp (stempel basah) watermark for Engineering validation body & textarea (~50% opacity)
  if (isSolved) {
    return (
      <div
        aria-hidden="true"
        className={`inline-flex items-center justify-center w-36 h-36 sm:w-44 sm:h-44 rounded-full border-[3px] border-emerald-600 p-1.5 -rotate-12 opacity-50 select-none pointer-events-none ${className}`}
      >
        <div className="w-full h-full rounded-full border-[1.5px] border-dashed border-emerald-600/90 flex flex-col items-center justify-center px-2 text-emerald-700">
          <span className="text-[0.55rem] sm:text-[0.62rem] font-extrabold uppercase tracking-[0.2em] leading-none mb-1.5">
            ENGINEERING
          </span>
          <div className="w-full py-1.5 border-y-2 border-emerald-600 flex items-center justify-center">
            <span className="text-lg sm:text-xl font-black uppercase tracking-[0.14em] leading-none">
              SOLVED
            </span>
          </div>
          <span className="text-[0.52rem] sm:text-[0.58rem] font-extrabold uppercase tracking-[0.18em] leading-none mt-1.5">
            VALIDATED
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`inline-flex items-stretch justify-center rounded-md border-[3px] border-amber-600 p-1 -rotate-6 opacity-50 select-none pointer-events-none ${className}`}
    >
      <div className="rounded-[3px] border-[1.5px] border-dashed border-amber-600/90 px-4 py-2.5 sm:px-6 sm:py-3.5 flex flex-col items-center justify-center text-center text-amber-700">
        <span className="text-[0.55rem] sm:text-[0.62rem] font-extrabold uppercase tracking-[0.22em] leading-none mb-1.5">
          ENGINEERING · REVISI
        </span>
        <span className="text-sm sm:text-lg font-black uppercase tracking-[0.12em] leading-tight whitespace-nowrap">
          PERLU INFO LANJUTAN
        </span>
        <span className="text-[0.52rem] sm:text-[0.58rem] font-extrabold uppercase tracking-[0.18em] leading-none mt-1.5">
          KLARIFIKASI CUSTOMER
        </span>
      </div>
    </div>
  );
}
