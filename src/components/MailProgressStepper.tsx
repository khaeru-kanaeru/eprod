import { Check } from 'lucide-react';
import { ThreadMessage, Ticket } from '../types/ngflow';
import {
  formatDateTime,
  formatPhaseDateTime,
  formatPhaseDelta,
  groupMessagesIntoRounds,
} from '../utils/ngflow';

interface MailProgressStepperProps {
  ticket: Ticket;
  messages?: ThreadMessage[];
  variant?: 'compact' | 'detailed' | 'vertical';
  inverted?: boolean;
}

interface PhaseStep {
  index: number;
  label: string;
  shortLabel: string;
  done: boolean;
  isCurrent: boolean;
  isWarning?: boolean;
  timeMs: number | null;
}

export function getTicketProgressPhases(
  ticket: Ticket,
  messages?: ThreadMessage[]
): {
  steps: PhaseStep[];
  completedCount: number;
  currentLabel: string;
  currentTimeMs: number | null;
  isNeedInfo: boolean;
} {
  const isSolved = ticket.status === 'solved';
  const isNeedInfo = ticket.status === 'need_info';

  const rounds = messages && messages.length > 0 ? groupMessagesIntoRounds(ticket, messages) : null;
  const activeRound = rounds && rounds.length > 0 ? rounds[rounds.length - 1] : null;
  const isReopenedRound = ticket.solveCount > 0 && !isSolved;

  const step1Done = true;
  const step2Done = Boolean(ticket.engViewedAtMs || isNeedInfo || isSolved);
  const step3Done = isSolved;
  const step4Done = isSolved && Boolean(ticket.prodReceivedAtMs);

  // Accurate active-round Phase 1 send time (handles Round 2+ reopened threads cleanly)
  const step1TimeMs =
    activeRound?.prodMessages[0]?.sentAtMs ||
    (isReopenedRound && ticket.lastSenderRole === 'produksi'
      ? ticket.lastMessageAtMs
      : ticket.reportedAtMs) ||
    ticket.reportedAtMs;

  // Accurate Phase 2 viewed time (never shows stale time if not yet viewed)
  const step2TimeMs = step2Done
    ? ticket.engViewedAtMs ||
      (isNeedInfo
        ? activeRound?.engMessages[0]?.sentAtMs || ticket.revisionRequestedAtMs || ticket.lastMessageAtMs
        : null) ||
      (isSolved ? activeRound?.solutionMessage?.sentAtMs || ticket.validatedAtMs : null)
    : null;

  // Accurate Phase 3 solution time (strictly null when current round is not solved yet)
  const step3TimeMs = step3Done
    ? activeRound?.solutionMessage?.sentAtMs || ticket.validatedAtMs || ticket.lastMessageAtMs
    : null;

  // Accurate Phase 4 user receipt time (strictly null when not yet received on current solved round)
  const step4TimeMs = step4Done ? ticket.prodReceivedAtMs : null;

  const completedCount =
    (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0) + (step4Done ? 1 : 0);

  const steps: PhaseStep[] = [
    {
      index: 1,
      label: 'Kirim Pesan',
      shortLabel: 'Terkirim',
      done: step1Done,
      isCurrent: !step2Done,
      timeMs: step1TimeMs,
    },
    {
      index: 2,
      label: isNeedInfo ? 'Dilihat (Perlu Info)' : 'Dilihat Eng',
      shortLabel: isNeedInfo ? 'Perlu Info' : 'Dilihat Eng',
      done: step2Done,
      isCurrent: step2Done && !step3Done,
      isWarning: isNeedInfo,
      timeMs: step2TimeMs,
    },
    {
      index: 3,
      label: 'Solusi Dikirim',
      shortLabel: 'Solusi Dikirim',
      done: step3Done,
      isCurrent: step3Done && !step4Done,
      timeMs: step3TimeMs,
    },
    {
      index: 4,
      label: 'Diterima User',
      shortLabel: 'Diterima',
      done: step4Done,
      isCurrent: step4Done,
      timeMs: step4TimeMs,
    },
  ];

  const activeStep = steps.find((s) => s.isCurrent) || steps[steps.length - 1];
  const currentLabel = step4Done
    ? 'Diterima User'
    : step3Done
      ? 'Solusi Dikirim'
      : isNeedInfo
        ? 'Perlu Info'
        : step2Done
          ? 'Dilihat Eng'
          : 'Terkirim';

  return {
    steps,
    completedCount,
    currentLabel,
    currentTimeMs: activeStep?.timeMs || step1TimeMs,
    isNeedInfo,
  };
}

export function MailProgressStepper({
  ticket,
  messages,
  variant = 'compact',
  inverted = false,
}: MailProgressStepperProps) {
  const { steps, completedCount, currentLabel, currentTimeMs, isNeedInfo } =
    getTicketProgressPhases(ticket, messages);
  const isAllDone = completedCount === 4;

  if (variant === 'compact') {
    const labelColor = inverted
      ? 'text-white/95'
      : isAllDone
        ? 'text-emerald-700'
        : completedCount === 3
          ? 'text-blue-700'
          : isNeedInfo
            ? 'text-amber-700'
            : completedCount === 2
              ? 'text-blue-700'
              : 'text-orange-700';

    return (
      <div
        className="flex items-center gap-1.5 min-w-0"
        role="group"
        aria-label={`Progress ${completedCount} dari 4 fase: ${currentLabel}`}
      >
        <div className="flex items-center shrink-0">
          {steps.map((step, idx) => {
            const dotClass = inverted
              ? step.done
                ? 'bg-white'
                : 'bg-white/30'
              : step.done
                ? isAllDone
                  ? 'bg-emerald-600'
                  : step.isWarning
                    ? 'bg-amber-500'
                    : step.index >= 3
                      ? 'bg-emerald-600'
                      : step.index === 2
                        ? 'bg-blue-600'
                        : 'bg-orange-500'
                : 'bg-slate-200';

            const ringClass = inverted
              ? step.isCurrent
                ? 'ring-2 ring-white/40'
                : ''
              : step.isCurrent
                ? isAllDone
                  ? 'ring-2 ring-emerald-200'
                  : step.isWarning
                    ? 'ring-2 ring-amber-200'
                    : step.index >= 3
                      ? 'ring-2 ring-emerald-200'
                      : step.index === 2
                        ? 'ring-2 ring-blue-200'
                        : 'ring-2 ring-orange-200'
                : '';

            const nextStep = steps[idx + 1];
            const connectorClass = inverted
              ? nextStep && nextStep.done
                ? 'bg-white/85'
                : 'bg-white/25'
              : nextStep && nextStep.done
                ? isAllDone || nextStep.index >= 3
                  ? 'bg-emerald-500'
                  : nextStep.isWarning
                    ? 'bg-amber-400'
                    : 'bg-blue-500'
                : 'bg-slate-200';

            return (
              <div key={step.index} className="flex items-center">
                <span
                  title={`${step.index}. ${step.label}${
                    step.done && step.timeMs ? ` (${formatDateTime(step.timeMs)})` : ' (Menunggu)'
                  }`}
                  className={`w-2 h-2 rounded-full transition-colors ${dotClass} ${ringClass}`}
                />
                {idx < steps.length - 1 && (
                  <span
                    className={`w-2.5 h-[1.5px] transition-colors ${connectorClass}`}
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-1 text-[0.66rem] leading-none min-w-0 truncate">
          <span className={`font-semibold truncate ${labelColor}`}>{currentLabel}</span>
        </div>
      </div>
    );
  }

  if (variant === 'vertical') {
    return (
      <div className="h-full min-h-[340px] p-2.5 sm:p-3 flex flex-col">
        <div className="flex items-center justify-between gap-1.5 pb-2 border-b border-slate-200/70 shrink-0">
          <span className="text-[0.62rem] font-extrabold uppercase tracking-wider text-slate-500">
            Fase Waktu
          </span>
          <span className="font-mono-tabular text-[0.62rem] font-bold text-slate-600">
            {completedCount}/4
          </span>
        </div>

        <div className="flex-1 flex flex-col pt-3 pb-1">
          {steps.map((step, idx) => {
            const isCompleted = step.done;
            const isLast = idx === steps.length - 1;
            const nextStep = steps[idx + 1];
            const prevStep = idx > 0 ? steps[idx - 1] : null;
            const nextDone = Boolean(nextStep?.done);

            const circleClass = isCompleted
              ? isAllDone || step.index >= 3
                ? 'bg-emerald-600 text-white border-emerald-600'
                : step.isWarning
                  ? 'bg-amber-500 text-white border-amber-500'
                  : step.index === 2
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-orange-600 text-white border-orange-600'
              : 'bg-white text-slate-400 border-slate-300';

            const activeRing = step.isCurrent
              ? isAllDone || step.index >= 3
                ? 'ring-2 ring-emerald-100'
                : step.isWarning
                  ? 'ring-2 ring-amber-100'
                  : step.index === 2
                    ? 'ring-2 ring-blue-100'
                    : 'ring-2 ring-orange-100'
              : '';

            const lineClass = nextDone
              ? isAllDone || (nextStep && nextStep.index >= 3)
                ? 'bg-emerald-500'
                : nextStep?.isWarning
                  ? 'bg-amber-400'
                  : 'bg-blue-500'
              : 'bg-slate-200';

            const deltaLabel =
              isCompleted && step.timeMs && prevStep?.done && prevStep.timeMs
                ? formatPhaseDelta(prevStep.timeMs, step.timeMs)
                : null;

            return (
              <div
                key={step.index}
                className={`relative flex items-start gap-2 ${
                  !isLast ? 'flex-1 min-h-[64px]' : 'shrink-0'
                }`}
                title={
                  isCompleted && step.timeMs
                    ? `${step.label}: ${formatDateTime(step.timeMs)}`
                    : `${step.label}: Menunggu`
                }
              >
                {/* Vertical connecting line stretching all the way to the next step */}
                {!isLast && (
                  <div
                    className={`absolute left-[9px] top-5 bottom-0 w-[1.5px] ${lineClass}`}
                    aria-hidden="true"
                  />
                )}

                {/* Step Circle Dot */}
                <div
                  className={`relative z-10 w-5 h-5 rounded-full border-2 flex items-center justify-center text-[0.6rem] font-mono-tabular font-bold shrink-0 transition-colors ${circleClass} ${activeRing}`}
                >
                  {isCompleted ? <Check className="w-3 h-3 stroke-[3]" /> : step.index}
                </div>

                {/* Step Text & Timestamps */}
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[0.68rem] font-bold leading-tight ${
                      isCompleted ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </div>
                  <div
                    className={`mt-0.5 text-[0.62rem] font-mono-tabular leading-snug ${
                      isCompleted ? 'text-slate-600 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {isCompleted && step.timeMs
                      ? formatPhaseDateTime(step.timeMs)
                      : isCompleted
                        ? 'Selesai'
                        : 'Menunggu'}
                  </div>
                  {deltaLabel && (
                    <div className="inline-block mt-0.5 px-1 py-0.5 rounded bg-slate-100/90 text-[0.58rem] font-mono-tabular font-semibold text-slate-500 leading-none">
                      {deltaLabel}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white/55 border-b border-white/80 px-4 sm:px-5 py-4">
      <div className="grid grid-cols-4 gap-0 relative">
        {steps.map((step, idx) => {
          const isCompleted = step.done;
          const nextStep = steps[idx + 1];
          const prevStep = idx > 0 ? steps[idx - 1] : null;
          const nextDone = Boolean(nextStep?.done);

          const circleClass = isCompleted
            ? isAllDone || step.index >= 3
              ? 'bg-emerald-600 text-white border-emerald-600'
              : step.isWarning
                ? 'bg-amber-500 text-white border-amber-500'
                : step.index === 2
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-orange-600 text-white border-orange-600'
            : 'bg-white text-slate-400 border-slate-300';

          const activeRing = step.isCurrent
            ? isAllDone || step.index >= 3
              ? 'ring-4 ring-emerald-100'
              : step.isWarning
                ? 'ring-4 ring-amber-100'
                : step.index === 2
                  ? 'ring-4 ring-blue-100'
                  : 'ring-4 ring-orange-100'
            : '';

          const lineClass = nextDone
            ? isAllDone || (nextStep && nextStep.index >= 3)
              ? 'bg-emerald-500'
              : nextStep?.isWarning
                ? 'bg-amber-400'
                : 'bg-blue-500'
            : 'bg-slate-200';

          const deltaLabel =
            isCompleted && step.timeMs && prevStep?.done && prevStep.timeMs
              ? formatPhaseDelta(prevStep.timeMs, step.timeMs)
              : null;

          return (
            <div
              key={step.index}
              className="relative flex flex-col items-center text-center px-1.5"
              title={
                isCompleted && step.timeMs
                  ? `${step.label}: ${formatDateTime(step.timeMs)}`
                  : `${step.label}: Menunggu`
              }
            >
              {/* Exact center-to-center connecting line */}
              {idx < steps.length - 1 && (
                <div
                  className={`absolute top-3 left-1/2 w-full h-[2px] ${lineClass}`}
                  aria-hidden="true"
                />
              )}

              {/* Dot */}
              <div
                className={`relative z-10 w-6 h-6 rounded-full border-2 flex items-center justify-center text-[0.7rem] font-mono-tabular font-bold transition-colors ${circleClass} ${activeRing}`}
              >
                {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : step.index}
              </div>

              {/* Label + Phase Time + Elapsed Delta */}
              <div
                className={`mt-2 text-xs font-bold leading-tight ${
                  isCompleted ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                {step.label}
              </div>
              <div
                className={`mt-0.5 text-[0.68rem] font-mono-tabular leading-snug ${
                  isCompleted ? 'text-slate-600 font-semibold' : 'text-slate-400'
                }`}
              >
                {isCompleted && step.timeMs
                  ? formatPhaseDateTime(step.timeMs)
                  : isCompleted
                    ? 'Selesai'
                    : 'Menunggu'}
              </div>
              {deltaLabel && (
                <div className="text-[0.65rem] font-mono-tabular text-slate-400 leading-none mt-0.5">
                  {deltaLabel}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
