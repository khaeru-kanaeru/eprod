import { useEffect, useRef } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Send } from 'lucide-react';
import { ENG_PROD_SECTIONS, NpdProjectInput } from '../types/bei';
import { formatDateShort } from '../utils/bei';

interface ProjectConfirmPreviewModalProps {
  open: boolean;
  mode: 'single' | 'batch';
  singleInput: NpdProjectInput | null;
  batchInputs: NpdProjectInput[];
  nextNo: number | null;
  isEditing: boolean;
  saving: boolean;
  onBack: () => void;
  onConfirm: () => void;
}

export function ProjectConfirmPreviewModal({
  open,
  mode,
  singleInput,
  batchInputs,
  nextNo,
  isEditing,
  saving,
  onBack,
  onConfirm,
}: ProjectConfirmPreviewModalProps) {
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => confirmBtnRef.current?.focus(), 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (saving) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onBack();
      } else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        onConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, saving, onBack, onConfirm]);

  if (!open) return null;

  const isBatch = mode === 'batch';

  return (
    <div
      className="fixed inset-0 z-130 bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmQueueTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onBack();
      }}
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl animate-modal-enter">
        {/* ENDOC Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#0B162C] via-[#152544] to-[#1D6BFF] text-white flex items-center justify-between gap-3">
          <div>
            <p className="text-[0.65rem] font-extrabold uppercase tracking-[0.16em] text-sky-200">
              Konfirmasi Sebelum Kirim Antrian
            </p>
            <h3 id="confirmQueueTitle" className="font-display text-base font-extrabold leading-tight">
              {isBatch
                ? `Preview Batch (${batchInputs.length} Project)`
                : isEditing
                  ? `Preview Perubahan Project #${nextNo ?? ''}`
                  : 'Preview Card Antrian Project'}
            </h3>
          </div>
          <span className="px-2 py-1 rounded-md bg-white/15 border border-white/25 font-mono-tabular text-[11px] font-bold">
            Enter = Konfirmasi
          </span>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto bg-[#F4F7FC]">
          {!isBatch && singleInput && (
            <div className="bg-white border border-[#D8E2F0] rounded-xl p-4 shadow-sm border-l-4 border-l-orange-500 space-y-3">
              {/* Top badges */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-tabular text-xs font-extrabold text-[#1D6BFF] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded">
                    #{nextNo ?? 'BARU'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#F8FAFD] border border-[#D8E2F0] text-[0.68rem] font-bold text-[#3B4B68]">
                    {singleInput.plant}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[0.68rem] font-extrabold ${
                      singleInput.requestType === 'RFP'
                        ? 'bg-orange-50 border-orange-200 text-orange-700'
                        : 'bg-blue-50 border-blue-200 text-blue-700'
                    }`}
                  >
                    {singleInput.requestType}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[0.68rem] font-bold text-slate-700">
                    {singleInput.changeType}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border bg-orange-50 border-orange-200 text-orange-700 text-[0.66rem] font-extrabold">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                  {isEditing ? 'UPDATE' : 'OPEN'}
                </span>
              </div>

              {/* Assy & Customer */}
              <div>
                <div className="font-mono-tabular text-lg font-extrabold text-[#0B162C]">
                  {singleInput.newAssy}
                </div>
                <div className="text-xs text-[#3B4B68] mt-0.5">
                  <strong>{singleInput.customer.toUpperCase()}</strong>
                  {singleInput.model ? ` • ${singleInput.model}` : ''}
                  {singleInput.oldAssy ? ` • Old: ${singleInput.oldAssy}` : ''}
                </div>
              </div>

              {/* Spec grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-2 border-t border-[#E6EDF7]">
                <div className="bg-[#F8FAFD] rounded-lg p-2 border border-[#E6EDF7]">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">CCT</div>
                  <div className="font-mono-tabular font-bold text-[#0B162C]">{singleInput.cct || 0}</div>
                </div>
                <div className="bg-[#F8FAFD] rounded-lg p-2 border border-[#E6EDF7]">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">PIC</div>
                  <div className="font-bold text-[#0B162C] truncate">{singleInput.pic || '—'}</div>
                </div>
                <div className="bg-[#F8FAFD] rounded-lg p-2 border border-[#E6EDF7]">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">Volume</div>
                  <div className="font-bold text-[#0B162C] truncate">{singleInput.volume || '—'}</div>
                </div>
                <div className="bg-[#F8FAFD] rounded-lg p-2 border border-[#E6EDF7]">
                  <div className="text-[10px] font-bold uppercase text-[#64748B]">RFQ / Total PO</div>
                  <div className="font-mono-tabular font-bold text-[#0B162C] truncate">
                    {singleInput.rfqNo || '—'} / {singleInput.totalPo || 0}
                  </div>
                </div>
              </div>

              {/* Dates grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {[
                  { label: 'Dwg Received', val: singleInput.dwgReceived, dot: 'bg-sky-500' },
                  { label: 'Order Date', val: singleInput.orderDate, dot: 'bg-orange-500' },
                  { label: 'ETD BEI', val: singleInput.etdBei, dot: 'bg-indigo-500' },
                  { label: 'ETA BEE', val: singleInput.etaBee, dot: 'bg-emerald-500' },
                ].map((d) => (
                  <div key={d.label} className="bg-white rounded-lg p-2 border border-[#D8E2F0]">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#64748B]">
                      <span className={`w-1.5 h-1.5 rounded-full ${d.dot}`} />
                      {d.label}
                    </div>
                    <div className="font-mono-tabular font-bold text-[#0B162C] mt-0.5">
                      {formatDateShort(d.val)}
                    </div>
                  </div>
                ))}
              </div>

              {/* 6-section flow preview */}
              <div className="pt-2 border-t border-[#E6EDF7] space-y-1.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]">
                  {singleInput.requestType === 'RFP'
                    ? 'Alur otomatis: Membuka 6 section ENG Production (OPEN)'
                    : 'Alur otomatis: Melewati ENG Production → langsung antrian ENG Breakdown'}
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {ENG_PROD_SECTIONS.map((sec) => (
                    <div
                      key={sec}
                      className={`text-center py-1 px-0.5 rounded text-[9.5px] font-extrabold border truncate ${
                        singleInput.requestType === 'RFP'
                          ? 'bg-orange-50 border-orange-200 text-orange-700'
                          : 'bg-slate-100 border-slate-200 text-slate-400'
                      }`}
                    >
                      {sec.split(' ')[0]}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {isBatch && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#3B4B68]">
                Sebanyak <strong className="text-[#0B162C]">{batchInputs.length} project</strong> akan dikirim ke antrian secara berurutan (mulai dari{' '}
                <strong className="font-mono-tabular text-[#1D6BFF]">#{nextNo ?? '—'}</strong>).
              </div>
              <div className="bg-white border border-[#D8E2F0] rounded-xl overflow-hidden max-h-[42vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#0B162C] text-white text-[10px] uppercase tracking-wider">
                    <tr>
                      <th className="px-2.5 py-2">No</th>
                      <th className="px-2.5 py-2">Plant / Tipe</th>
                      <th className="px-2.5 py-2">New Assy</th>
                      <th className="px-2.5 py-2">Customer &amp; Model</th>
                      <th className="px-2.5 py-2">Order Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchInputs.map((item, idx) => (
                      <tr key={`${item.newAssy}-${idx}`}>
                        <td className="px-2.5 py-2 font-mono-tabular font-bold text-[#1D6BFF]">
                          #{nextNo != null ? nextNo + idx : idx + 1}
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <span className="font-bold text-slate-700">{item.plant}</span>{' '}
                          <span
                            className={`px-1 py-0.5 rounded text-[10px] font-extrabold ${
                              item.requestType === 'RFP'
                                ? 'bg-orange-50 text-orange-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {item.requestType}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 font-mono-tabular font-bold text-[#0B162C]">
                          {item.newAssy}
                        </td>
                        <td className="px-2.5 py-2 text-slate-700">
                          <strong>{item.customer}</strong>
                          {item.model ? ` • ${item.model}` : ''}
                        </td>
                        <td className="px-2.5 py-2 font-mono-tabular text-slate-600 whitespace-nowrap">
                          {formatDateShort(item.orderDate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={onBack}
            className="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali Edit (Esc)
          </button>

          <button
            ref={confirmBtnRef}
            type="button"
            disabled={saving}
            onClick={onConfirm}
            className="h-10 px-5 rounded-lg bg-orange-600 hover:bg-orange-700 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:ring-offset-2 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isBatch ? (
              <Send className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {saving
              ? 'Mengirim…'
              : isBatch
                ? `Konfirmasi & Kirim ${batchInputs.length} Project`
                : isEditing
                  ? 'Konfirmasi & Simpan'
                  : 'Konfirmasi & Kirim Antrian'}
          </button>
        </div>
      </div>
    </div>
  );
}
