import {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  GripVertical,
  KeyRound,
  RotateCcw,
} from 'lucide-react';
import { EprodWordmark } from './EprodBrand';
import { ThemeSwitcher } from './ThemeSwitcher';
import { AppTheme } from '../utils/theme';

interface PortalGateProps {
  onAuthenticate: (code: string) => Promise<void>;
  onOpenDashboardPreview: () => void;
  theme: AppTheme;
  onChangeTheme: (theme: AppTheme) => void;
  loading: boolean;
  error: string | null;
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'NPD',
    detail: 'Input project baru & jadwal target drawing',
  },
  {
    step: '02',
    title: 'ENG Breakdown',
    detail: 'Filter antrian, atur Start Plan BD & 6 section',
  },
  {
    step: '03',
    title: 'Send PL to Marketing',
    detail: 'Kirim PL (RFP lanjut Prod, RFQ Close Total)',
  },
  {
    step: '04',
    title: 'ENG Production',
    detail: 'Eksekusi 6 section produksi khusus status RFP',
  },
] as const;

function BlueprintSpiralCap({ position }: { position: 'top' | 'bottom' }) {
  return (
    <svg
      viewBox="0 0 96 28"
      className={`w-full h-7 pointer-events-none select-none ${
        position === 'bottom' ? 'opacity-90' : ''
      }`}
      aria-hidden="true"
    >
      <ellipse cx="48" cy="14" rx="45" ry="12" fill="#0A2B66" stroke="#93C5FD" strokeWidth="1.2" />
      <ellipse cx="48" cy="14" rx="35" ry="9" fill="none" stroke="#DBEAFE" strokeWidth="1.1" strokeOpacity="0.85" />
      <ellipse cx="48" cy="14" rx="25" ry="6.4" fill="none" stroke="#93C5FD" strokeWidth="1" strokeOpacity="0.75" />
      <ellipse cx="48" cy="14" rx="15" ry="3.8" fill="#06193D" stroke="#DBEAFE" strokeWidth="0.9" strokeOpacity="0.75" />
      <circle cx="48" cy="14" r="4" fill="#041028" />
    </svg>
  );
}

export function PortalGate({
  onAuthenticate,
  onOpenDashboardPreview,
  theme,
  onChangeTheme,
  loading,
  error,
}: PortalGateProps) {
  const [pinDigits, setPinDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [showPin, setShowPin] = useState(false);
  const [isUnrolled, setIsUnrolled] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const pinBoxRefs = useRef<Array<HTMLInputElement | null>>([]);
  const dragStartXRef = useRef(0);
  const startProgressRef = useRef(0);
  const didDragRef = useRef(false);

  const code = pinDigits.join('');

  // Keep unrolled if auth error returns
  useEffect(() => {
    if (error) {
      setIsUnrolled(true);
      setShowForm(true);
    }
  }, [error]);

  // Reveal login form right as the blueprint paper finishes unrolling
  useEffect(() => {
    if (!isUnrolled) {
      setShowForm(false);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setShowForm(true);
      window.setTimeout(() => pinBoxRefs.current[0]?.focus(), 40);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowForm(true);
      window.setTimeout(() => pinBoxRefs.current[0]?.focus(), 80);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [isUnrolled]);

  const handleDigitChange = (idx: number, rawValue: string) => {
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      setPinDigits((prev) => {
        const next = [...prev];
        next[idx] = '';
        return next;
      });
      return;
    }

    if (clean.length === 1) {
      setPinDigits((prev) => {
        const next = [...prev];
        next[idx] = clean;
        return next;
      });
      if (idx < 5) {
        pinBoxRefs.current[idx + 1]?.focus();
      }
      return;
    }

    // Multi-character input / autofill fallback
    const startIdx = clean.length >= 6 ? 0 : idx;
    const chars = clean.slice(0, 6 - startIdx).split('');
    setPinDigits((prev) => {
      const next = [...prev];
      chars.forEach((ch, offset) => {
        next[startIdx + offset] = ch;
      });
      return next;
    });
    const nextFocus = Math.min(5, startIdx + chars.length);
    pinBoxRefs.current[nextFocus]?.focus();
  };

  const handleDigitKeyDown = (idx: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (pinDigits[idx]) {
        e.preventDefault();
        setPinDigits((prev) => {
          const next = [...prev];
          next[idx] = '';
          return next;
        });
      } else if (idx > 0) {
        e.preventDefault();
        setPinDigits((prev) => {
          const next = [...prev];
          next[idx - 1] = '';
          return next;
        });
        pinBoxRefs.current[idx - 1]?.focus();
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      pinBoxRefs.current[Math.max(0, idx - 1)]?.focus();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      pinBoxRefs.current[Math.min(5, idx + 1)]?.focus();
    }
  };

  const handleDigitPaste = (idx: number, e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const startIdx = pasted.length >= 2 ? 0 : idx;
    const chars = pasted.slice(0, 6 - startIdx).split('');
    setPinDigits((prev) => {
      const next = pasted.length >= 2 ? ['', '', '', '', '', ''] : [...prev];
      chars.forEach((ch, offset) => {
        next[startIdx + offset] = ch;
      });
      return next;
    });
    const focusIdx = Math.min(5, startIdx + chars.length - (chars.length >= 6 ? 1 : 0));
    pinBoxRefs.current[focusIdx]?.focus();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(code)) return;
    void onAuthenticate(code);
  };

  const handleOpenBlueprint = () => {
    setDragProgress(null);
    setIsUnrolled(true);
  };

  const handleRollBack = () => {
    setDragProgress(null);
    setShowForm(false);
    setIsUnrolled(false);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartXRef.current = e.clientX;
    startProgressRef.current = isUnrolled ? 1 : 0;
    didDragRef.current = false;
    setDragProgress(isUnrolled ? 1 : 0);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (dragProgress === null) return;
    const stageWidth = stageRef.current?.getBoundingClientRect().width || 560;
    const pullSpan = Math.max(220, stageWidth * 0.72);
    const deltaLeft = dragStartXRef.current - e.clientX; // positive when dragged LEFT
    if (Math.abs(deltaLeft) > 6) {
      didDragRef.current = true;
    }
    const next = Math.min(1, Math.max(0, startProgressRef.current + deltaLeft / pullSpan));
    setDragProgress(next);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    if (dragProgress === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalProgress = dragProgress;
    setDragProgress(null);

    if (!didDragRef.current) {
      // Simple click/tap on pull bar -> smoothly unroll blueprint
      if (!isUnrolled) setIsUnrolled(true);
      return;
    }
    setIsUnrolled(finalProgress >= 0.28);
  };

  const visualProgress = dragProgress !== null ? dragProgress : isUnrolled ? 1 : 0;
  const isDragging = dragProgress !== null;
  // Keep leading TARIK flap peeking just to the left of the coiled tube at rest
  const revealedFraction = 0.16 + visualProgress * 0.84;
  const hiddenLeftPct = Math.max(0, (1 - revealedFraction) * 100);
  // As paper unrolls to left, remaining roll cylinder on far right stays tucked flush & slims slightly
  const rollScaleX = 1 - visualProgress * 0.36;

  return (
    <div className="min-h-screen app-canvas flex flex-col">
      <div className="h-1 w-full endoc-gradient-bar" />

      <header className="glass-header-eng sticky top-0 z-40">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <EprodWordmark className="h-7 w-auto shrink-0" />
            <span className="hidden sm:inline-block w-px h-5 bg-[#D8E2F0]" aria-hidden="true" />
            <div className="min-w-0 leading-tight">
              <div className="font-display font-extrabold text-xs sm:text-sm text-[#0B162C] tracking-tight truncate">
                Engineering Progress Drawing
              </div>
              <div className="text-[0.64rem] font-medium text-[#64748B] truncate">
                Drawing Workflow &amp; Analytics
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenDashboardPreview}
              className="h-8 px-3 rounded-lg border border-[#D8E2F0] bg-white hover:bg-[#EEF3FA] text-xs font-bold text-[#0B162C] inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#1D6BFF]" />
              <span className="hidden sm:inline">Lihat Dashboard</span>
            </button>
            <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} />
          </div>
        </div>
      </header>

      <main className="flex-1 login-blueprint-canvas relative overflow-x-hidden flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center min-h-[calc(100vh-3.75rem)]">
          {/* LEFT: App Name & Workflow Details on White + Subtle Blue Gradient Square Grid */}
          <section className="lg:col-span-6 px-6 sm:px-12 lg:pl-16 xl:pl-24 lg:pr-10 py-10 lg:py-14 relative z-10">
            <div className="max-w-xl space-y-6">
              <div className="space-y-3.5">
                <EprodWordmark className="h-9 sm:h-10 w-auto" />
                <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#1D6BFF]">
                  Sistem Alur Kerja &amp; Kontrol Progress Drawing
                </p>
                <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#0B162C] tracking-tight leading-[1.12] text-balance">
                  Kendali Antrian &amp; Progress Drawing Terpadu
                </h1>
                <p className="text-sm sm:text-[0.95rem] text-[#3B4B68] leading-relaxed">
                  Platform antrian berurutan mulai dari input project NPD, filter &amp; penjadwalan ENG Breakdown, pengiriman Send PL to Marketing, hingga penyelesaian 6 section ENG Production untuk status RFP.
                </p>
              </div>

              <div className="glass-panel rounded-xl overflow-hidden divide-y divide-[#E6EDF7]">
                {WORKFLOW_STEPS.map((item) => (
                  <div
                    key={item.step}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-md bg-[#EFF6FF] border border-[#BFDBFE] font-mono-tabular text-[0.7rem] font-extrabold text-[#1D6BFF] inline-flex items-center justify-center shrink-0">
                        {item.step}
                      </span>
                      <span className="font-display font-bold text-sm text-[#0B162C] whitespace-nowrap">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-xs text-[#64748B] sm:text-right leading-snug pl-8 sm:pl-0">
                      {item.detail}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Akses Manager (Read-Only) &amp; Admin Lisensi tersedia melalui PIN resmi.
                </p>
                {!isUnrolled && (
                  <button
                    type="button"
                    onClick={handleOpenBlueprint}
                    className="h-9 px-4 rounded-lg endoc-gradient text-white font-display font-bold text-xs inline-flex items-center gap-1.5 shadow-sm hover:opacity-95 cursor-pointer transition-opacity whitespace-nowrap shrink-0"
                  >
                    Buka Form Login
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* RIGHT: Rolled Blueprint Paper bleeding off the right viewport edge */}
          <section className="lg:col-span-6 relative flex items-center justify-end py-8 lg:py-12 pr-0 min-h-[460px] lg:min-h-[580px]">
            <div
              ref={stageRef}
              className="relative w-full max-w-[660px] h-[500px] sm:h-[530px] flex items-center justify-end select-none"
            >
              {/* Instruction callout gliding leftward beside rolled blueprint when closed */}
              <div
                className={`absolute right-[118px] sm:right-[142px] top-1/2 -translate-y-1/2 z-30 flex items-center transition-all duration-300 ${
                  visualProgress > 0.14
                    ? 'opacity-0 pointer-events-none translate-x-4'
                    : 'opacity-100 translate-x-0'
                }`}
              >
                <div className="flex items-center animate-blueprint-pull-card">
                  <button
                    type="button"
                    onClick={handleOpenBlueprint}
                    className="group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6BFF] rounded-2xl p-1"
                  >
                    <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl border border-[#B9C9E0] dark:border-sky-400/35 bg-white/95 dark:bg-[#0F1E3A]/95 backdrop-blur-md shadow-[0_14px_34px_-10px_rgba(29,107,255,0.28)] group-hover:border-[#1D6BFF] group-hover:shadow-[0_16px_38px_-8px_rgba(29,107,255,0.4)] transition-all">
                      {/* Animated fading & gliding left-pointing geometric chevrons (<<<) */}
                      <div
                        className="flex items-center -space-x-1.5 pr-0.5 text-[#1D6BFF] dark:text-sky-400 shrink-0"
                        aria-hidden="true"
                      >
                        <svg
                          viewBox="0 0 20 26"
                          className="w-4 h-5 fill-current animate-blueprint-chevron-3"
                        >
                          <path d="M16.5 2L7.5 13L16.5 24H10.2L1.2 13L10.2 2H16.5Z" />
                        </svg>
                        <svg
                          viewBox="0 0 20 26"
                          className="w-4 h-5 fill-current animate-blueprint-chevron-2"
                        >
                          <path d="M16.5 2L7.5 13L16.5 24H10.2L1.2 13L10.2 2H16.5Z" />
                        </svg>
                        <svg
                          viewBox="0 0 20 26"
                          className="w-3.5 h-4 fill-current animate-blueprint-chevron-1"
                        >
                          <path d="M16.5 2L7.5 13L16.5 24H10.2L1.2 13L10.2 2H16.5Z" />
                        </svg>
                      </div>

                      <div className="text-left">
                        <div className="font-display font-extrabold text-xs sm:text-sm text-[#0B162C] dark:text-white tracking-tight whitespace-nowrap">
                          Tarik untuk Login
                        </div>
                        <div className="text-[0.68rem] font-medium text-[#64748B] dark:text-sky-200/80 whitespace-nowrap">
                          Geser blueprint ke kiri
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Dashed blueprint pull guide line leading to the flap */}
                  <div
                    className="hidden sm:block w-6 border-t-2 border-dashed border-[#1D6BFF]/45 dark:border-sky-300/45 -ml-1"
                    aria-hidden="true"
                  />
                </div>
              </div>

              {/* Unfurling Flat Blueprint Sheet (anchored past right viewport edge + gentle tease nudge when closed) */}
              <div
                className={`absolute right-[-40px] top-0 bottom-0 w-[calc(100%+24px)] sm:w-[calc(100%+32px)] ${
                  !isUnrolled && !isDragging ? 'animate-blueprint-tease' : ''
                }`}
              >
                <div
                  className="relative w-full h-full rounded-l-xl overflow-hidden blueprint-paper-sheet"
                  style={{
                    clipPath: `inset(0 0 0 ${hiddenLeftPct}%)`,
                    transition: isDragging
                      ? 'none'
                      : 'clip-path 650ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {/* Technical inner frame & drafting corner registration marks */}
                  <div
                    className="pointer-events-none absolute inset-4 right-16 border border-white/25 rounded-sm"
                    aria-hidden="true"
                  >
                    <span className="absolute -top-1.5 -left-1.5 text-[10px] font-mono-tabular text-sky-200/80">+</span>
                    <span className="absolute -bottom-1.5 -left-1.5 text-[10px] font-mono-tabular text-sky-200/80">+</span>
                    <span className="absolute -top-1.5 -right-1.5 text-[10px] font-mono-tabular text-sky-200/80">+</span>
                    <span className="absolute -bottom-1.5 -right-1.5 text-[10px] font-mono-tabular text-sky-200/80">+</span>
                  </div>

                  {/* Leading Curled Paper Edge & Draggable Pull Lip */}
                  <div
                    role="button"
                    tabIndex={isUnrolled ? -1 : 0}
                    aria-label="Tarik gulungan blueprint ke kiri untuk membuka form login"
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenBlueprint();
                      }
                    }}
                    className="absolute top-0 bottom-0 w-10 sm:w-12 z-20 blueprint-leading-flap border-l border-sky-200/60 flex flex-col items-center justify-center gap-2 cursor-grab active:cursor-grabbing touch-none"
                    style={{
                      left: `${hiddenLeftPct}%`,
                      transition: isDragging
                        ? 'none'
                        : 'left 650ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  >
                    <GripVertical className="w-4 h-4 text-white/85" />
                    <span
                      className="font-mono-tabular text-[0.62rem] font-extrabold tracking-[0.2em] uppercase text-sky-100/90"
                      style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                    >
                      TARIK
                    </span>
                  </div>

                  {/* Unrolled Login Form — fades in after blueprint paper opens */}
                  <div
                    className={`relative h-full pl-14 sm:pl-16 pr-20 sm:pr-28 py-7 sm:py-9 flex flex-col justify-between transition-all duration-300 ${
                      showForm
                        ? 'opacity-100 translate-x-0 pointer-events-auto'
                        : 'opacity-0 translate-x-6 pointer-events-none'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-white/20 pb-4">
                      <div>
                        <p className="text-[0.66rem] font-extrabold uppercase tracking-[0.18em] text-sky-200">
                          OTENTIKASI LISENSI · DWG-GATE
                        </p>
                        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight mt-0.5">
                          Masuk Portal Kerja
                        </h2>
                        <p className="text-xs text-sky-100/80 mt-1">
                          Masukkan 6 digit kode PIN lisensi dari Admin.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRollBack}
                        title="Gulung kembali blueprint"
                        className="h-8 px-2.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 text-[0.68rem] font-bold text-white inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Gulung</span>
                      </button>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4 my-auto py-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="bei-pin-input"
                            className="inline-flex items-center gap-1.5 text-[0.68rem] font-extrabold uppercase tracking-wider text-sky-100"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-sky-300" />
                            <span>Kode PIN Lisensi (6 Digit)</span>
                          </label>

                          <div className="inline-flex items-center gap-2">
                            {code.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPinDigits(['', '', '', '', '', '']);
                                  pinBoxRefs.current[0]?.focus();
                                }}
                                className="text-[0.66rem] font-bold text-sky-200 hover:text-white cursor-pointer transition-colors"
                              >
                                Hapus
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowPin((prev) => !prev)}
                              aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-white/25 bg-white/10 hover:bg-white/20 text-[0.66rem] font-bold text-sky-100 cursor-pointer transition-colors"
                            >
                              {showPin ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              <span>{showPin ? 'Sembunyikan' : 'Lihat PIN'}</span>
                            </button>
                          </div>
                        </div>

                        <div
                          className="grid grid-cols-6 gap-2 sm:gap-2.5"
                          role="group"
                          aria-label="Masukkan 6 digit kode PIN lisensi"
                        >
                          {pinDigits.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                pinBoxRefs.current[idx] = el;
                              }}
                              id={idx === 0 ? 'bei-pin-input' : undefined}
                              type={showPin ? 'text' : 'password'}
                              inputMode="numeric"
                              autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                              maxLength={6}
                              value={digit}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => handleDigitChange(idx, e.target.value)}
                              onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                              onPaste={(e) => handleDigitPaste(idx, e)}
                              placeholder="•"
                              aria-label={`Digit PIN ke-${idx + 1}`}
                              className={`w-full h-12 sm:h-13 rounded-xl text-center outline-none font-mono-tabular text-xl font-extrabold transition-all blueprint-pin-input ${
                                digit
                                  ? 'border-sky-300 shadow-[0_4px_12px_-2px_rgba(56,189,248,0.35)]'
                                  : ''
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="px-3 py-2.5 rounded-lg border border-red-300/70 bg-red-950/60 text-xs font-semibold text-red-100"
                        >
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading || code.length !== 6}
                        style={{ backgroundColor: '#ffffff', color: '#0B162C' }}
                        className="w-full h-11 rounded-xl font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-md hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-all"
                      >
                        {loading ? 'Memverifikasi Lisensi…' : 'Masuk ke Portal'}
                        {!loading && <ArrowRight className="w-4 h-4 text-[#1D6BFF]" />}
                      </button>

                      <button
                        type="button"
                        onClick={onOpenDashboardPreview}
                        className="w-full h-10 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-xs font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <BarChart3 className="w-4 h-4 text-sky-200" />
                        Buka Dashboard Monitoring (Read-Only)
                      </button>
                    </form>

                    <div className="pt-3 border-t border-white/20 flex items-center gap-2 text-[0.7rem] text-sky-100/85">
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      <span>Nama PIC &amp; role akses dimuat otomatis dari lisensi Anda.</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3D Rolled Blueprint Cylinder pinned & bleeding off the far-right viewport edge */}
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`relative z-30 h-[518px] sm:h-[548px] w-[96px] mr-[-28px] flex flex-col justify-between cursor-grab active:cursor-grabbing touch-none ${
                  !isUnrolled && !isDragging ? 'animate-blueprint-cylinder' : ''
                }`}
                style={
                  isUnrolled || isDragging
                    ? {
                        transform: `scaleX(${rollScaleX})`,
                        transformOrigin: 'right center',
                        transition: isDragging
                          ? 'none'
                          : 'transform 650ms cubic-bezier(0.16, 1, 0.3, 1)',
                      }
                    : undefined
                }
                aria-hidden="true"
              >
                <BlueprintSpiralCap position="top" />
                <div className="flex-1 w-full blueprint-roll-body relative overflow-hidden">
                  {/* Subtle vertical crease lines */}
                  <div className="absolute inset-y-0 left-3 w-px bg-white/25" />
                  <div className="absolute inset-y-0 left-8 w-px bg-sky-200/30" />
                </div>
                <BlueprintSpiralCap position="bottom" />
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
