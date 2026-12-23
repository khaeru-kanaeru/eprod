import React, { useEffect, useState } from 'react';
import { Clock, RotateCcw, Save, X } from 'lucide-react';
import type { SlaConfig, TicketPriority } from '../types/ngflow';
import { DEFAULT_SLA_CONFIG, formatMinutesShort, normalizeSlaConfig } from '../utils/slaAndExport';

interface SlaConfigModalProps {
  isOpen: boolean;
  config: SlaConfig;
  onClose: () => void;
  onSave: (next: SlaConfig) => void;
}

const PRIORITY_ROWS: {
  key: TicketPriority;
  label: string;
  desc: string;
  accentClass: string;
}[] = [
  {
    key: 'critical',
    label: 'Critical (Line Stop)',
    desc: 'Target respon cepat & penyelesaian darurat',
    accentClass: 'text-[#DC2626]',
  },
  {
    key: 'high',
    label: 'High',
    desc: 'Prioritas tinggi dengan potensi ganggu output',
    accentClass: 'text-[#D97706]',
  },
  {
    key: 'normal',
    label: 'Normal',
    desc: 'Temuan reguler di jalur produksi',
    accentClass: 'text-[#334155]',
  },
];

export const SlaConfigModal: React.FC<SlaConfigModalProps> = ({
  isOpen,
  config,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<SlaConfig>(config);

  useEffect(() => {
    if (isOpen) {
      setDraft(normalizeSlaConfig(config));
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const updateField = (
    priority: TicketPriority,
    field: 'responseMinutes' | 'resolveMinutes',
    rawValue: string
  ) => {
    const parsed = Number(rawValue);
    setDraft((prev) => ({
      ...prev,
      [priority]: {
        ...prev[priority],
        [field]: Number.isFinite(parsed) ? parsed : 0,
      },
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeSlaConfig(draft);
    onSave(normalized);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sla-config-modal-title"
    >
      <div className="flex w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Clock className="h-4.5 w-4.5 text-[#1A56DB]" />
            <div>
              <h2
                id="sla-config-modal-title"
                className="text-[14px] font-bold tracking-tight text-slate-900"
              >
                Pengaturan Target SLA &amp; Eskalasi Overdue
              </h2>
              <p className="text-[11px] text-slate-500">
                Digunakan untuk menandai overdue, warning, dan urutan antrean di portal Admin ENG.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
            aria-label="Tutup pengaturan SLA"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-3.5 py-2.5">Prioritas</th>
                  <th className="px-3 py-2.5">Respon ENG (Menit)</th>
                  <th className="px-3 py-2.5">Target Solve (Menit)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PRIORITY_ROWS.map((row) => {
                  const target = draft[row.key];
                  return (
                    <tr key={row.key} className="bg-white">
                      <td className="px-3.5 py-3 align-top">
                        <div className={`text-[12.5px] font-bold ${row.accentClass}`}>
                          {row.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{row.desc}</div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <input
                          type="number"
                          min={5}
                          max={1440}
                          step={5}
                          value={target.responseMinutes}
                          onChange={(e) =>
                            updateField(row.key, 'responseMinutes', e.target.value)
                          }
                          className="font-mono-tabular w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-900 focus:border-[#1A56DB] focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                        <div className="font-mono-tabular mt-1 text-[10.5px] text-slate-500">
                          = {formatMinutesShort(target.responseMinutes)}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <input
                          type="number"
                          min={15}
                          max={10080}
                          step={15}
                          value={target.resolveMinutes}
                          onChange={(e) =>
                            updateField(row.key, 'resolveMinutes', e.target.value)
                          }
                          className="font-mono-tabular w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-900 focus:border-[#1A56DB] focus:outline-none focus:ring-2 focus:ring-blue-100"
                        />
                        <div className="font-mono-tabular mt-1 text-[10.5px] text-slate-500">
                          = {formatMinutesShort(target.resolveMinutes)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-3">
            <div>
              <div className="text-[12px] font-semibold text-slate-800">
                Ambang Peringatan (Warning Threshold)
              </div>
              <p className="text-[11px] text-slate-500">
                Tiket ditandai mendekati batas SLA saat waktu berjalan melewati persentase ini.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={50}
                max={95}
                step={5}
                value={draft.warningThresholdPct}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    warningThresholdPct: Number(e.target.value) || 75,
                  }))
                }
                className="font-mono-tabular w-20 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-[12.5px] font-semibold text-slate-900 focus:border-[#1A56DB] focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              <span className="text-[12px] font-semibold text-slate-600">%</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3.5">
            <button
              type="button"
              onClick={() => setDraft({ ...DEFAULT_SLA_CONFIG })}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Default
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1A56DB] px-4 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#1E40AF]"
              >
                <Save className="h-3.5 w-3.5" />
                Simpan Target SLA
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
