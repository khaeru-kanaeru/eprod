import { useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { Role, Ticket } from '../types/ngflow';
import { PairCard } from './PairCard';

interface ValidatedPairPanelProps {
  role: Role;
  allSolvedCount: number;
  tickets: Ticket[];
  photoCache: Record<string, string>;
  onEnsurePhoto: (photoId: string) => void;
  onEditValidation: (ticketId: string) => void;
  onZoomImage: (src: string, caption: string) => void;
}

export function ValidatedPairPanel({
  role,
  allSolvedCount,
  tickets,
  photoCache,
  onEnsurePhoto,
  onEditValidation,
  onZoomImage,
}: ValidatedPairPanelProps) {
  const [defaultExpanded, setDefaultExpanded] = useState(true);
  const [cardOverrides, setCardOverrides] = useState<Record<string, boolean>>({});

  const isCardExpanded = (id: string) => {
    if (id in cardOverrides) return cardOverrides[id];
    return defaultExpanded;
  };

  const toggleCard = (id: string) => {
    setCardOverrides((prev) => {
      const current = id in prev ? prev[id] : defaultExpanded;
      return { ...prev, [id]: !current };
    });
  };

  const toggleAllCards = () => {
    setDefaultExpanded((prev) => !prev);
    setCardOverrides({});
  };

  const title =
    role === 'engineering' ? 'Sudah Solved · Tervalidasi' : 'Sudah Solved · Hasil Validasi';

  return (
    <div className="bg-white border border-emerald-200/80 rounded-xl shadow-xs overflow-hidden">
      <div className="px-4 py-3 bg-emerald-50/45 border-b border-emerald-200/80 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-[3px] bg-emerald-500 shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{title}</span>
          <span className="font-mono-tabular text-emerald-700 shrink-0">({tickets.length})</span>
        </h2>

        {tickets.length > 0 && (
          <button
            type="button"
            onClick={toggleAllCards}
            title={
              defaultExpanded
                ? 'Collapse semua kartu tervalidasi menjadi ringkas'
                : 'Expand semua kartu tervalidasi untuk lihat detail'
            }
            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 cursor-pointer inline-flex items-center gap-1 transition-colors shrink-0"
          >
            {defaultExpanded ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5 text-slate-500" />
                <span>Collapse</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5 text-slate-500" />
                <span>Expand</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="p-4 space-y-3.5">
        {allSolvedCount === 0 ? (
          <div className="py-10 px-5 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-semibold text-slate-600">Belum ada dokumen tervalidasi</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="py-10 px-5 text-center border border-dashed border-slate-200 rounded-lg">
            <p className="text-sm font-semibold text-slate-600">Tidak ada hasil yang cocok</p>
          </div>
        ) : (
          tickets.map((ticket) => (
            <PairCard
              key={ticket.id}
              ticket={ticket}
              role={role}
              photoCache={photoCache}
              expanded={isCardExpanded(ticket.id)}
              onToggleExpand={() => toggleCard(ticket.id)}
              onEnsurePhoto={onEnsurePhoto}
              onEditValidation={onEditValidation}
              onZoomImage={onZoomImage}
            />
          ))
        )}
      </div>
    </div>
  );
}
