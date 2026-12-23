import { CheckCircle2, Minus, RefreshCw } from 'lucide-react';
import { ENG_PROD_SECTIONS, EngProdSectionId, EngProdSectionsMap, RequestType } from '../types/bei';
import { countClosedSections, formatDateTimeId } from '../utils/bei';

const SHORT_TILE_LABEL: Record<EngProdSectionId, string> = {
  'Joint Drawing': 'J-DWG',
  'Housing Drawing': 'H-DWG',
  'Layout Jig': 'JIG',
  'J/S Acc': 'JSA',
  'Drawing Visual': 'DWG-V',
  'J/S Finishing': 'JSF',
};

interface SectionProgressPillsProps {
  requestType: RequestType;
  sections: EngProdSectionsMap;
  highlightSection?: EngProdSectionId;
  compact?: boolean;
}

/** 6-section progress strip using ENDOC's iconic skewed parallelogram tiles (.mon-tile) */
export function SectionProgressPills({
  requestType,
  sections,
  highlightSection,
  compact = false,
}: SectionProgressPillsProps) {
  if (requestType !== 'RFP') {
    return (
      <div
        className={`mon-grid-strip grid grid-cols-6 w-full min-w-0 px-1 ${
          compact ? 'gap-[3px]' : 'gap-1 sm:gap-1.5'
        }`}
        title="RFQ — Melewati ENG Production"
      >
        {ENG_PROD_SECTIONS.map((sec) => (
          <div
            key={sec}
            className={`mon-tile mon-tile-na min-w-0 ${
              compact ? 'py-1 px-0.5 rounded-[4px] min-h-[28px]' : 'py-1.5 px-1 rounded-[5px] min-h-[40px]'
            }`}
          >
            <div className="mon-tile-inner gap-0.5 min-w-0">
              <span className={`mon-tile-label ${compact ? 'text-[0.46rem] sm:text-[0.5rem]' : 'text-[0.52rem] sm:text-[0.58rem]'}`}>
                {SHORT_TILE_LABEL[sec]}
              </span>
              <Minus className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} mon-tile-icon shrink-0`} strokeWidth={2.2} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const closedCount = countClosedSections(sections);

  return (
    <div className="space-y-1 w-full min-w-0">
      <div
        className={`mon-grid-strip grid grid-cols-6 w-full min-w-0 px-1 ${
          compact ? 'gap-[3px]' : 'gap-1 sm:gap-1.5'
        }`}
        role="group"
        aria-label="Matriks Status 6 Section ENG Production"
      >
        {ENG_PROD_SECTIONS.map((sec) => {
          const entry = sections[sec];
          const isClosed = entry?.status === 'close';
          const isHighlighted = highlightSection === sec;
          const tileClass = isClosed ? 'mon-tile-closed' : 'mon-tile-open';
          const title = isClosed
            ? `${sec}: CLOSE (${formatDateTimeId(entry.closedAtMs)})${entry.remarks ? ` — ${entry.remarks}` : ''}`
            : `${sec}: OPEN`;

          return (
            <div
              key={sec}
              title={title}
              className={`mon-tile ${tileClass} min-w-0 ${
                compact
                  ? 'py-1 px-0.5 rounded-[4px] min-h-[30px]'
                  : 'py-1.5 px-1 rounded-[5px] min-h-[42px]'
              } ${isHighlighted ? 'ring-2 ring-[#1D6BFF] ring-offset-1 z-10' : ''}`}
            >
              <div className="mon-tile-inner gap-0.5 min-w-0">
                <span className={`mon-tile-label ${compact ? 'text-[0.46rem] sm:text-[0.5rem]' : 'text-[0.52rem] sm:text-[0.59rem]'}`}>
                  {SHORT_TILE_LABEL[sec]}
                </span>
                {isClosed ? (
                  <CheckCircle2
                    className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} mon-tile-icon shrink-0`}
                    strokeWidth={2.2}
                  />
                ) : (
                  <RefreshCw
                    className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'} mon-tile-icon shrink-0`}
                    strokeWidth={2.1}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-[0.62rem] font-semibold text-[#64748B] font-mono-tabular">
        {closedCount}/{ENG_PROD_SECTIONS.length} section close
      </div>
    </div>
  );
}
