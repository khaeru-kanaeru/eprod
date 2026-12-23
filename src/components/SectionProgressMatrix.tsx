import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Minus,
  RefreshCw,
} from 'lucide-react';
import {
  AdminMonitoringStatus,
  ENG_SECTION_IDS,
  EngSectionId,
  SectionTaskStatus,
} from '../types/ngflow';
import { ENG_SECTION_META } from '../utils/ngflow';

export const SECTION_GRID_SHORT_LABEL: Record<EngSectionId, string> = {
  'Part List': 'Part List',
  WOS: 'WOS',
  JointDrawing: 'J-DWG',
  HousingDrawing: 'H-DWG',
  JigDrawing: 'JIG-DWG',
  DrawingVisual: 'DWG-V',
  JobStationACC: 'JSA',
  JobStationFin: 'JSF',
  JigBoard: 'JIG BOARD',
};

export interface SectionMatrixCellData {
  affected: boolean;
  status?: SectionTaskStatus;
  closedCount?: number;
  totalCount?: number;
  picNames?: string[];
  assignedPicNames?: string[];
}

interface SectionProgressMatrixProps {
  cellsBySection: Partial<Record<EngSectionId, SectionMatrixCellData>>;
  compact?: boolean;
  highlightSection?: 'ALL' | EngSectionId;
}

function renderStatusIcon(
  status: SectionTaskStatus | 'open_overall' | 'na',
  compact?: boolean
) {
  const cls = compact ? 'w-3 h-3 shrink-0' : 'w-4 h-4 shrink-0';
  if (status === 'close') {
    return <CheckCircle2 className={`${cls} mon-tile-icon`} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (status === 'pending') {
    return <AlertTriangle className={`${cls} mon-tile-icon`} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (status === 'open') {
    return <RefreshCw className={`${cls} mon-tile-icon`} strokeWidth={2.1} aria-hidden="true" />;
  }
  if (status === 'open_overall') {
    return <Clock className={`${cls} mon-tile-icon`} strokeWidth={2.2} aria-hidden="true" />;
  }
  return <Minus className={`${cls} mon-tile-icon`} strokeWidth={2.2} aria-hidden="true" />;
}

export function SectionProgressMatrix({
  cellsBySection,
  compact = false,
  highlightSection = 'ALL',
}: SectionProgressMatrixProps) {
  return (
    <div
      className={`mon-grid-strip grid grid-cols-9 ${
        compact ? 'gap-[3px] px-1.5 py-0.5 min-w-0' : 'gap-1.5 px-2.5 py-1 min-w-[500px]'
      } w-full`}
      role="group"
      aria-label="Matriks Status 9 Section ENG"
    >
      {ENG_SECTION_IDS.map((secId) => {
        const cell = cellsBySection[secId];
        const affected = Boolean(cell?.affected);
        const status: SectionTaskStatus | 'na' = affected ? cell?.status || 'open' : 'na';

        const tileClass =
          status === 'close'
            ? 'mon-tile-closed'
            : status === 'pending'
              ? 'mon-tile-pending'
              : status === 'open'
                ? 'mon-tile-progress'
                : 'mon-tile-na';

        const statusLabel =
          status === 'close'
            ? 'Closed'
            : status === 'pending'
              ? 'Pending'
              : status === 'open'
                ? 'On Progress'
                : 'Tidak Terdampak';

        const tooltipParts = [`${ENG_SECTION_META[secId].label}: ${statusLabel}`];
        if (affected && cell?.totalCount && cell.totalCount > 1) {
          tooltipParts.push(`(${cell.closedCount || 0}/${cell.totalCount} close)`);
        }
        if (cell?.picNames && cell.picNames.length > 0) {
          tooltipParts.push(`PIC: ${cell.picNames.join(', ')}`);
        } else if (cell?.assignedPicNames && cell.assignedPicNames.length > 0) {
          tooltipParts.push(`Target PIC: ${cell.assignedPicNames.join(', ')}`);
        }

        const isHighlighted = highlightSection !== 'ALL' && highlightSection === secId;
        const isDimmed = highlightSection !== 'ALL' && highlightSection !== secId;

        return (
          <div
            key={secId}
            title={tooltipParts.join(' · ')}
            className={`mon-tile ${tileClass} ${
              compact
                ? 'py-1 px-0.5 rounded-[4px] min-h-[34px]'
                : 'py-1.5 px-1 rounded-[5px] min-h-[50px]'
            } ${isHighlighted ? 'ring-2 ring-[#1D6BFF] ring-offset-1 z-10' : ''} ${
              isDimmed ? 'opacity-40' : ''
            }`}
          >
            <div className={`mon-tile-inner ${compact ? 'gap-0.5' : 'gap-1'}`}>
              <span
                className={`mon-tile-label ${
                  compact ? 'text-[0.5rem]' : 'text-[0.61rem]'
                }`}
              >
                {SECTION_GRID_SHORT_LABEL[secId]}
              </span>

              {renderStatusIcon(status, compact)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface MonitoringStatusTileProps {
  status: AdminMonitoringStatus;
  unassigned?: boolean;
  ticketSolved?: boolean;
  compact?: boolean;
}

export function MonitoringStatusTile({
  status,
  unassigned = false,
  ticketSolved = false,
  compact = false,
}: MonitoringStatusTileProps) {
  let badgeClass = 'mon-status-progress';
  let label = 'ON PROG';
  let fullTitle = 'Status: On Progress';

  if (unassigned) {
    if (ticketSolved) {
      badgeClass = 'mon-status-closed';
      label = 'SOLVED';
      fullTitle = 'Status: Solved oleh Engineering';
    } else {
      badgeClass = 'mon-status-na';
      label = 'ANTRI';
      fullTitle = 'Status: Menunggu Admin ENG menentukan section terdampak';
    }
  } else if (status === 'close') {
    badgeClass = 'mon-status-closed';
    label = 'CLOSED';
    fullTitle = 'Status: Semua Section Closed';
  } else if (status === 'pending') {
    badgeClass = 'mon-status-pending';
    label = 'PENDING';
    fullTitle = 'Status: Pending';
  } else if (status === 'on_progress') {
    badgeClass = 'mon-status-progress';
    label = 'ON PROG';
    fullTitle = 'Status: On Progress (sebagian section sudah close)';
  } else {
    badgeClass = 'mon-status-open';
    label = 'OPEN';
    fullTitle = 'Status: Open (section terdampak aktif, belum ada yang close)';
  }

  return (
    <div
      title={fullTitle}
      className={`mon-status-badge ${badgeClass} ${
        compact
          ? 'px-2 py-1 rounded-md gap-1.5 text-[0.6rem]'
          : 'px-2.5 py-2 rounded-lg gap-2 text-[0.68rem] min-w-[92px] max-w-[106px]'
      }`}
    >
      <span
        className={`mon-status-dot shrink-0 rounded-full ${compact ? 'w-1.5 h-1.5' : 'w-2 h-2'}`}
        aria-hidden="true"
      />
      <span className="mon-status-text">{label}</span>
    </div>
  );
}

export function SectionMatrixLegend() {
  return (
    <div
      className="inline-flex items-center gap-3.5 flex-wrap text-[0.7rem] font-semibold text-[#3B4B68]"
      aria-label="Keterangan warna status section"
    >
      <span className="inline-flex items-center gap-1.5">
        <span className="mon-tile mon-tile-closed w-[22px] h-[16px] rounded-[4px] inline-flex items-center justify-center shrink-0">
          <span className="mon-tile-inner">
            <CheckCircle2 className="w-2.5 h-2.5 mon-tile-icon" strokeWidth={2.5} aria-hidden="true" />
          </span>
        </span>
        <span>Closed</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="mon-tile mon-tile-progress w-[22px] h-[16px] rounded-[4px] inline-flex items-center justify-center shrink-0">
          <span className="mon-tile-inner">
            <RefreshCw className="w-2.5 h-2.5 mon-tile-icon" strokeWidth={2.4} aria-hidden="true" />
          </span>
        </span>
        <span>On Progress</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="mon-tile mon-tile-open w-[22px] h-[16px] rounded-[4px] inline-flex items-center justify-center shrink-0">
          <span className="mon-tile-inner">
            <Clock className="w-2.5 h-2.5 mon-tile-icon" strokeWidth={2.4} aria-hidden="true" />
          </span>
        </span>
        <span>Open</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="mon-tile mon-tile-pending w-[22px] h-[16px] rounded-[4px] inline-flex items-center justify-center shrink-0">
          <span className="mon-tile-inner">
            <AlertTriangle className="w-2.5 h-2.5 mon-tile-icon" strokeWidth={2.4} aria-hidden="true" />
          </span>
        </span>
        <span>Pending</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="mon-tile mon-tile-na w-[22px] h-[16px] rounded-[4px] inline-flex items-center justify-center shrink-0">
          <span className="mon-tile-inner">
            <Minus className="w-2.5 h-2.5 mon-tile-icon" strokeWidth={2.5} aria-hidden="true" />
          </span>
        </span>
        <span>Tidak Terdampak</span>
      </span>
    </div>
  );
}
