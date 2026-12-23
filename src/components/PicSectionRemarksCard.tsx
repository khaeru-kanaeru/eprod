import { useEffect } from 'react';
import {
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Layers,
  PauseCircle,
  User,
} from 'lucide-react';
import { Ticket } from '../types/ngflow';
import {
  computeAdminMonitoringStatus,
  ENG_SECTION_META,
  formatPhaseDateTime,
} from '../utils/ngflow';

interface PicSectionRemarksCardProps {
  ticket: Ticket;
  photoCache: Record<string, string>;
  onEnsurePhoto?: (photoId: string) => void;
  onZoomImage?: (src: string, caption: string) => void;
  compact?: boolean;
}

export function PicSectionRemarksCard({
  ticket,
  photoCache,
  onEnsurePhoto,
  onZoomImage,
  compact = false,
}: PicSectionRemarksCardProps) {
  const sections = ticket.affectedSections || [];

  useEffect(() => {
    if (!onEnsurePhoto || sections.length === 0) return;
    for (const secId of sections) {
      const st = ticket.sectionStates?.[secId];
      if (st?.hasEvidence && st.evidencePhotoId) {
        onEnsurePhoto(st.evidencePhotoId);
      }
    }
  }, [sections, ticket.sectionStates, onEnsurePhoto]);

  if (sections.length === 0) return null;

  const closedCount = sections.filter(
    (sec) => ticket.sectionStates?.[sec]?.status === 'close'
  ).length;
  const monitoringStatus = computeAdminMonitoringStatus(ticket);

  const summaryBadge =
    monitoringStatus === 'close'
      ? {
          label: `Semua Close (${closedCount}/${sections.length})`,
          cls: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        }
      : monitoringStatus === 'pending'
        ? {
            label: `Pending (${closedCount}/${sections.length} Close)`,
            cls: 'text-amber-700 bg-amber-50 border-amber-200',
          }
        : monitoringStatus === 'on_progress'
          ? {
              label: `On Progress (${closedCount}/${sections.length} Close)`,
              cls: 'text-[#1D6BFF] bg-sky-50 border-sky-200',
            }
          : {
              label: `Open (0/${sections.length} Close)`,
              cls: 'text-[#EA580C] bg-orange-50 border-orange-200',
            };

  return (
    <div
      className={`rounded-xl border border-[#D8E2F0] bg-[#F8FAFD] overflow-hidden ${
        compact ? 'text-xs' : ''
      }`}
    >
      <div className="px-3 py-2 bg-[#EEF4FC] border-b border-[#D8E2F0] flex items-center justify-between gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-extrabold uppercase tracking-wider text-[#0B162C]">
          <Layers className="w-3.5 h-3.5 text-[#1D6BFF] shrink-0" />
          <span>Remarks PIC ENG per Section Terdampak</span>
        </span>
        <span
          className={`px-2 py-0.5 text-[0.65rem] font-extrabold rounded-md border ${summaryBadge.cls}`}
        >
          {summaryBadge.label}
        </span>
      </div>

      <div className="divide-y divide-[#E2E8F0] bg-white">
        {sections.map((secId) => {
          const meta = ENG_SECTION_META[secId];
          const st = ticket.sectionStates?.[secId];
          const status = st?.status || 'open';
          const evidenceSrc =
            st?.hasEvidence && st.evidencePhotoId ? photoCache[st.evidencePhotoId] : '';

          const statusMeta =
            status === 'close'
              ? {
                  label: 'Close',
                  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                  icon: <CheckCircle2 className="w-3 h-3 shrink-0" />,
                }
              : status === 'pending'
                ? {
                    label: 'Pending',
                    cls: 'bg-amber-50 text-amber-700 border-amber-200',
                    icon: <PauseCircle className="w-3 h-3 shrink-0" />,
                  }
                : {
                    label: 'Open',
                    cls: 'bg-orange-50 text-orange-700 border-orange-200',
                    icon: <Clock className="w-3 h-3 shrink-0" />,
                  };

          return (
            <div key={secId} className={compact ? 'px-3 py-2 space-y-1' : 'px-3.5 py-2.5 space-y-1.5'}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span className="text-xs font-extrabold text-[#0B162C]">
                    {meta?.label || secId}
                  </span>
                  {st?.picName && (
                    <span className="inline-flex items-center gap-1 text-[0.7rem] font-semibold text-[#475569]">
                      <User className="w-3 h-3 text-[#1D6BFF] shrink-0" />
                      <span>{st.picName}</span>
                    </span>
                  )}
                  {(st?.closedAtMs || st?.updatedAtMs) && st?.picName && (
                    <span className="font-mono-tabular text-[0.66rem] text-[#64748B]">
                      ·{' '}
                      {status === 'close' && st.closedAtMs
                        ? formatPhaseDateTime(st.closedAtMs)
                        : formatPhaseDateTime(st.updatedAtMs)}
                    </span>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[0.64rem] font-extrabold uppercase tracking-wider rounded border shrink-0 ${statusMeta.cls}`}
                >
                  {statusMeta.icon}
                  <span>{statusMeta.label}</span>
                </span>
              </div>

              {status === 'pending' && st?.pendingReason && (
                <div className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200/80 text-[0.72rem] text-amber-900">
                  <span className="font-bold">Alasan Pending: </span>
                  <span className="whitespace-pre-wrap break-words">{st.pendingReason}</span>
                </div>
              )}

              {st?.note ? (
                <p className="text-xs text-[#1E293B] whitespace-pre-wrap break-words leading-relaxed">
                  {st.note}
                </p>
              ) : (
                <p className="text-[0.7rem] italic text-[#94A3B8]">
                  {status === 'close'
                    ? 'Tindakan selesai (Close) tanpa catatan tambahan.'
                    : 'Belum ada remarks dari PIC ENG.'}
                </p>
              )}

              {st?.hasEvidence && st.evidencePhotoId && (
                <div className="pt-1">
                  {evidenceSrc ? (
                    <button
                      type="button"
                      onClick={() =>
                        onZoomImage?.(
                          evidenceSrc,
                          `Evidence ${meta?.label || secId} · ${ticket.assyNo}${
                            st.picName ? ` (${st.picName})` : ''
                          }`
                        )
                      }
                      className="group inline-flex items-center gap-2 p-1 pr-2.5 rounded-lg border border-[#D8E2F0] bg-[#F8FAFD] hover:border-[#1D6BFF] hover:bg-white cursor-pointer transition-colors"
                    >
                      <img
                        src={evidenceSrc}
                        referrerPolicy="no-referrer"
                        alt={`Evidence ${meta?.label || secId}`}
                        className="w-10 h-10 object-cover rounded border border-slate-200 bg-slate-950 shrink-0"
                      />
                      <span className="text-[0.7rem] font-bold text-[#1D6BFF] inline-flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 shrink-0" />
                        <span>Lihat Evidence</span>
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[0.68rem] text-[#64748B]">
                      <ImageIcon className="w-3 h-3 shrink-0" />
                      <span>
                        {st.evidencePhotoId in photoCache && !photoCache[st.evidencePhotoId]
                          ? 'Foto evidence tidak tersedia.'
                          : 'Memuat evidence PIC ENG...'}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
