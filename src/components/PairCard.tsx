import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Edit3,
  Eye,
  Image as ImageIcon,
  ZoomIn,
} from 'lucide-react';
import { Role, Ticket } from '../types/ngflow';
import { FALLBACK_TAG, formatDateTime, PRIORITY_META } from '../utils/ngflow';
import { KebabMenu, KebabMenuGroup } from './KebabMenu';
import { MailProgressStepper } from './MailProgressStepper';
import { PicSectionRemarksCard } from './PicSectionRemarksCard';
import { TicketStatusMarker } from './TicketStatusMarker';

interface PairCardProps {
  ticket: Ticket;
  role: Role;
  photoCache: Record<string, string>;
  expanded?: boolean;
  onToggleExpand?: () => void;
  onEnsurePhoto: (photoId: string) => void;
  onEditValidation: (ticketId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
}

export function PairCard({
  ticket,
  role,
  photoCache,
  expanded: controlledExpanded,
  onToggleExpand,
  onEnsurePhoto,
  onEditValidation,
  onZoomImage,
}: PairCardProps) {
  const [internalExpanded, setInternalExpanded] = useState(true);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;

  const handleToggleExpand = () => {
    if (onToggleExpand) {
      onToggleExpand();
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  const tags = ticket.tags && ticket.tags.length > 0 ? ticket.tags : [FALLBACK_TAG];
  const prodPhotoSrc =
    ticket.hasProdPhoto && ticket.prodPhotoId ? photoCache[ticket.prodPhotoId] : null;
  const engPhotoSrc =
    ticket.hasEngPhoto && ticket.engPhotoId ? photoCache[ticket.engPhotoId] : null;
  const priorityInfo = PRIORITY_META[ticket.priority];

  useEffect(() => {
    if (!isExpanded) return;
    if (ticket.hasProdPhoto && ticket.prodPhotoId && !photoCache[ticket.prodPhotoId]) {
      onEnsurePhoto(ticket.prodPhotoId);
    }
    if (ticket.hasEngPhoto && ticket.engPhotoId && !photoCache[ticket.engPhotoId]) {
      onEnsurePhoto(ticket.engPhotoId);
    }
  }, [
    isExpanded,
    ticket.hasProdPhoto,
    ticket.prodPhotoId,
    ticket.hasEngPhoto,
    ticket.engPhotoId,
    photoCache,
    onEnsurePhoto,
  ]);

  const cardMenuGroups: KebabMenuGroup[] = [
    {
      title: 'Aksi Dokumen',
      items: [
        ...(role === 'engineering'
          ? [
              {
                id: 'edit-validation',
                label: 'Edit Validasi',
                icon: <Edit3 className="w-3.5 h-3.5" />,
                onClick: () => onEditValidation(ticket.id),
              },
            ]
          : []),
        {
          id: 'view-detail',
          label: 'Lihat Detail Lengkap',
          icon: <Eye className="w-3.5 h-3.5" />,
          onClick: () => onEditValidation(ticket.id),
        },
        {
          id: 'toggle-expand',
          label: isExpanded ? 'Collapse Kartu' : 'Expand Detail',
          icon: isExpanded ? (
            <ChevronsDownUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronsUpDown className="w-3.5 h-3.5" />
          ),
          onClick: handleToggleExpand,
        },
      ],
    },
    ...(prodPhotoSrc || engPhotoSrc
      ? [
          {
            title: 'Lampiran Foto',
            items: [
              ...(prodPhotoSrc
                ? [
                    {
                      id: 'zoom-prod',
                      label: 'Lihat Foto Customer',
                      icon: <ZoomIn className="w-3.5 h-3.5" />,
                      onClick: () =>
                        onZoomImage(prodPhotoSrc, `Foto Bukti Customer (${ticket.assyNo})`),
                    },
                  ]
                : []),
              ...(engPhotoSrc
                ? [
                    {
                      id: 'zoom-eng',
                      label: 'Lihat Foto Engineering',
                      icon: <ZoomIn className="w-3.5 h-3.5" />,
                      onClick: () =>
                        onZoomImage(engPhotoSrc, `Foto Validasi Engineering (${ticket.assyNo})`),
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];

  return (
    <article className="border border-emerald-200 rounded-xl bg-white shadow-xs overflow-hidden transition-colors hover:border-emerald-300">
      {/* Metadata Header Row (Clickable to Collapse / Expand) */}
      <div
        onClick={handleToggleExpand}
        className={`px-3.5 py-3 bg-emerald-50/45 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors hover:bg-emerald-50/70 ${
          isExpanded ? 'border-b border-emerald-200/80' : ''
        }`}
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleExpand();
            }}
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? `Collapse detail validasi ${ticket.assyNo}`
                : `Expand detail validasi ${ticket.assyNo}`
            }
            title={isExpanded ? 'Collapse kartu' : 'Expand detail'}
            className="p-1 -ml-1 mt-0.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-emerald-100/80 cursor-pointer shrink-0 transition-colors"
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs">
              <TicketStatusMarker status="solved" />
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className={`font-mono-tabular font-bold ${priorityInfo.textClass}`}>
                {priorityInfo.shortLabel}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-mono-tabular font-bold text-slate-900 text-[0.82rem]">
                {ticket.assyNo}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular font-semibold text-slate-700">
                {ticket.cctNo}
              </span>
              {ticket.wpNo && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-tabular font-semibold text-blue-700">
                    WP {ticket.wpNo}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <strong className="text-orange-800 font-semibold">{ticket.prodPic}</strong>
                <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                <strong className="text-blue-800 font-semibold">{ticket.engPic}</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-emerald-700 font-semibold">
                {formatDateTime(ticket.validatedAtMs)}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-600 truncate max-w-[340px]">
                {tags.map((t) => `#${t}`).join(' · ')}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:block">
            <MailProgressStepper ticket={ticket} variant="compact" />
          </div>
          <KebabMenu
            groups={cardMenuGroups}
            ariaLabel={`Menu dokumen ${ticket.assyNo}`}
            stopPropagation
          />
        </div>
      </div>

      {/* Pair-to-Pair Split Columns (Visible when Expanded) */}
      {isExpanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {/* Production Column */}
          <div className="p-4 flex flex-col gap-2 bg-white">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-orange-700">Keluhan Customer</span>
              <span className="font-mono-tabular text-slate-400">
                {formatDateTime(ticket.reportedAtMs)}
              </span>
            </div>

            <div className="text-[0.87rem] text-slate-900 whitespace-pre-wrap break-words leading-relaxed">
              {ticket.rawText}
            </div>

            {ticket.revisionNote && (
              <div className="mt-1 pt-2 border-t border-slate-100 text-xs space-y-1 text-slate-700">
                <div>
                  <span className="font-semibold text-amber-800">Revisi Engineering:</span>{' '}
                  {ticket.revisionNote}
                </div>
                {ticket.revisionReply && (
                  <div>
                    <span className="font-semibold text-slate-900">Klarifikasi Customer:</span>{' '}
                    {ticket.revisionReply}
                  </div>
                )}
              </div>
            )}

            {ticket.hasProdPhoto &&
              (prodPhotoSrc ? (
                <img
                  src={prodPhotoSrc}
                  referrerPolicy="no-referrer"
                  onClick={() =>
                    onZoomImage(prodPhotoSrc, `Foto Bukti Customer (${ticket.assyNo})`)
                  }
                  alt={`Foto Bukti Customer ${ticket.assyNo}`}
                  className="mt-1 max-h-[108px] max-w-[176px] object-cover rounded-lg border border-slate-200 cursor-zoom-in self-start hover:opacity-90 transition-opacity"
                />
              ) : (
                <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Memuat foto Customer...</span>
                </div>
              ))}
          </div>

          {/* Engineering Column */}
          <div className="p-4 flex flex-col gap-2 bg-slate-50/40">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-blue-700">Solusi & Validasi Engineering</span>
            </div>

            <div className="text-[0.87rem] text-slate-900 whitespace-pre-wrap break-words leading-relaxed">
              {ticket.engSolution}
            </div>

            {ticket.hasEngPhoto &&
              (engPhotoSrc ? (
                <img
                  src={engPhotoSrc}
                  referrerPolicy="no-referrer"
                  onClick={() =>
                    onZoomImage(engPhotoSrc, `Foto Validasi Engineering (${ticket.assyNo})`)
                  }
                  alt={`Foto Validasi Engineering ${ticket.assyNo}`}
                  className="mt-1 max-h-[108px] max-w-[176px] object-cover rounded-lg border border-slate-200 cursor-zoom-in self-start hover:opacity-90 transition-opacity"
                />
              ) : (
                <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Memuat foto validasi...</span>
                </div>
              ))}
            {ticket.affectedSections.length > 0 && (
              <div className="mt-1.5">
                <PicSectionRemarksCard
                  ticket={ticket}
                  photoCache={photoCache}
                  onEnsurePhoto={onEnsurePhoto}
                  onZoomImage={onZoomImage}
                  compact
                />
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
