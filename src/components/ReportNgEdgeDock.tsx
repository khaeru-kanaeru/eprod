import React, { useRef, useState } from 'react';
import { ChevronLeft, Pencil } from 'lucide-react';

interface ReportNgEdgeDockProps {
  onOpen: () => void;
}

const DRAG_OPEN_THRESHOLD_PX = -44;
const CLICK_MAX_MOVEMENT_PX = 8;

export function ReportNgEdgeDock({ onOpen }: ReportNgEdgeDockProps) {
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    maxAbsDelta: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    maxAbsDelta: 0,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      maxAbsDelta: 0,
    };
    setIsDragging(true);
    setDragOffsetX(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    const rawDelta = e.clientX - state.startX;
    state.maxAbsDelta = Math.max(state.maxAbsDelta, Math.abs(rawDelta));
    const clamped = Math.max(-155, Math.min(8, rawDelta));
    setDragOffsetX(clamped);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    const finalDelta = e.clientX - state.startX;
    const wasClick = !cancelled && state.maxAbsDelta < CLICK_MAX_MOVEMENT_PX;
    const pulledEnough = !cancelled && finalDelta <= DRAG_OPEN_THRESHOLD_PX;

    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    setIsDragging(false);
    setDragOffsetX(0);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (wasClick || pulledEnough) {
      onOpen();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  };

  return (
    <div
      className="fixed right-0 top-[130px] h-[calc(100vh-152px)] min-h-[340px] max-h-[880px] z-40 pointer-events-none select-none flex items-stretch"
      aria-label="Dock Report NG Document Baru"
    >
      {/* Outer periodic peek wrapper stays pointer-events-none so offscreen width never blocks page controls */}
      <div
        className={`dock-peek-wrap pointer-events-none h-full animate-dock-peek ${
          isDragging ? 'is-dragging' : ''
        }`}
        style={
          isDragging
            ? { transform: `translate3d(${dragOffsetX}px, 0, 0)` }
            : undefined
        }
      >
        {/* Sliding Card: only the translated card itself has pointer-events-auto so hover/clicks require touching the visible strip */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Buat Report NG Document Baru (klik atau tarik ke kiri, Alt+Q)"
          title="Klik atau tarik ke kiri untuk Buat Report NG Document Baru (Alt+Q)"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
          onKeyDown={handleKeyDown}
          className={`group pointer-events-auto h-full w-[224px] translate-x-[170px] sm:translate-x-[162px] ${
            isDragging
              ? 'transition-none cursor-grabbing'
              : 'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:translate-x-[144px] sm:hover:translate-x-[136px] cursor-grab'
          } touch-pan-y rounded-l-xl bg-[#0B162C] border-y border-l border-[#1E335A] shadow-[-8px_10px_28px_rgba(11,22,44,0.22)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1D6BFF]/30 flex items-stretch overflow-hidden`}
        >
          {/* Visible Peeking Left Strip */}
          <div className="w-[54px] sm:w-[62px] shrink-0 h-full flex flex-col items-center justify-between py-4 px-1.5 relative border-r border-white/15 bg-gradient-to-b from-[#F97316] via-[#EA580C] to-[#C2410C]">
            <div className="flex flex-col items-center gap-1 text-white shrink-0">
              <ChevronLeft className="w-4 h-4 transition-transform duration-300 group-hover:-translate-x-1" />
              <span className="w-0.5 h-5 rounded-full bg-white/55" aria-hidden="true" />
            </div>

            <div className="flex-1 flex items-center justify-center overflow-visible">
              <div className="-rotate-90 whitespace-nowrap inline-flex items-center gap-2.5 text-white">
                <Pencil className="w-4 h-4 shrink-0 text-white/95" />
                <span className="font-display text-sm sm:text-[0.95rem] font-bold tracking-wide">
                  Buat Report NG Baru
                </span>
              </div>
            </div>

            <kbd className="px-1.5 py-0.5 text-[0.6rem] font-mono-tabular font-bold text-white bg-[#0B162C]/35 border border-white/25 rounded leading-none shrink-0">
              Alt+Q
            </kbd>
          </div>

          {/* Revealed Right Body */}
          <div className="flex-1 p-4 flex flex-col justify-between text-white bg-[#0B162C]">
            <div className="space-y-1.5">
              <p className="font-display text-sm font-bold text-white">
                Lepas untuk buka
              </p>
              <p className="text-[0.72rem] text-slate-300 leading-relaxed">
                Tarik ke kiri atau klik untuk membuka form Report NG Document baru.
              </p>
            </div>
            <div className="text-[0.68rem] font-mono-tabular text-[#7DD3FC] font-semibold">
              ENDOC · Customer
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
