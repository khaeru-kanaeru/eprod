import { ClipboardEvent } from 'react';
import { ClipboardPaste, Plus, Trash2 } from 'lucide-react';
import { ChangeType, NpdProjectInput, PlantCode, RequestType } from '../types/bei';
import {
  normalizeCustomerName,
  normalizePicName,
  parseDateFlexible,
  todayIso,
} from '../utils/bei';

export interface BatchRowItem {
  key: string;
  plant: string;
  requestType: string;
  changeType: string;
  oldAssy: string;
  newAssy: string;
  model: string;
  customer: string;
  cct: string;
  pic: string;
  volume: string;
  rfqNo: string;
  dwgReceived: string;
  orderDate: string;
  etdBei: string;
  etaBee: string;
  totalPo: string;
}

type BatchFieldKey = Exclude<keyof BatchRowItem, 'key'>;

export const BATCH_COLUMNS: Array<{
  key: BatchFieldKey;
  label: string;
  width: string;
  required?: boolean;
  mono?: boolean;
  placeholder?: string;
}> = [
  { key: 'plant', label: 'Plant', width: 'w-[84px]', placeholder: 'HE-EXP' },
  { key: 'requestType', label: 'RFP/RFQ', width: 'w-[76px]', placeholder: 'RFP' },
  { key: 'changeType', label: 'New/Modif', width: 'w-[84px]', placeholder: 'New' },
  { key: 'oldAssy', label: 'Old / Similar Assy', width: 'w-[140px]', mono: true },
  { key: 'newAssy', label: 'New Assy *', width: 'w-[150px]', required: true, mono: true },
  { key: 'model', label: 'Model', width: 'w-[110px]' },
  { key: 'customer', label: 'Customer *', width: 'w-[130px]', required: true },
  { key: 'cct', label: 'CCT', width: 'w-[68px]', mono: true, placeholder: '0' },
  { key: 'pic', label: 'PIC', width: 'w-[100px]' },
  { key: 'volume', label: 'Volume', width: 'w-[100px]' },
  { key: 'rfqNo', label: 'Rocket/RFQ No.', width: 'w-[116px]', mono: true },
  { key: 'dwgReceived', label: 'Dwg Received', width: 'w-[112px]', mono: true, placeholder: 'YYYY-MM-DD' },
  { key: 'orderDate', label: 'Order Date', width: 'w-[112px]', mono: true, placeholder: 'YYYY-MM-DD' },
  { key: 'etdBei', label: 'ETD BEI', width: 'w-[112px]', mono: true, placeholder: 'YYYY-MM-DD' },
  { key: 'etaBee', label: 'ETA BEE', width: 'w-[112px]', mono: true, placeholder: 'YYYY-MM-DD' },
  { key: 'totalPo', label: 'Total PO', width: 'w-[76px]', mono: true, placeholder: '0' },
];

export function createEmptyBatchRow(): BatchRowItem {
  return {
    key: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    plant: 'HE-EXP',
    requestType: 'RFP',
    changeType: 'New',
    oldAssy: '',
    newAssy: '',
    model: '',
    customer: '',
    cct: '',
    pic: '',
    volume: '',
    rfqNo: '',
    dwgReceived: todayIso(),
    orderDate: todayIso(),
    etdBei: '',
    etaBee: '',
    totalPo: '',
  };
}

function normalizePlant(raw: string): PlantCode {
  return raw.trim().toUpperCase().includes('DOM') ? 'HE-DOM' : 'HE-EXP';
}

function normalizeRequestType(raw: string): RequestType {
  return raw.trim().toUpperCase().includes('RFQ') ? 'RFQ' : 'RFP';
}

function normalizeChangeType(raw: string): ChangeType {
  const s = raw.trim().toLowerCase();
  if (s.includes('mod')) return 'Modif';
  if (s === '-' || s === '—') return '-';
  return 'New';
}

export function isRowBlank(row: BatchRowItem): boolean {
  return (
    !row.newAssy.trim() &&
    !row.customer.trim() &&
    !row.oldAssy.trim() &&
    !row.model.trim() &&
    !row.rfqNo.trim()
  );
}

export function batchRowToInput(row: BatchRowItem): NpdProjectInput | null {
  const newAssy = row.newAssy.trim();
  const customer = normalizeCustomerName(row.customer);
  if (!newAssy || !customer) return null;

  const dwg = row.dwgReceived.trim();
  const ord = row.orderDate.trim();
  const etd = row.etdBei.trim();
  const eta = row.etaBee.trim();

  const cctNum = Number(String(row.cct).replace(/[^0-9]/g, '')) || 0;
  const poNum = Number(String(row.totalPo).replace(/[^0-9]/g, '')) || 0;

  return {
    plant: normalizePlant(row.plant),
    requestType: normalizeRequestType(row.requestType),
    changeType: normalizeChangeType(row.changeType),
    oldAssy: row.oldAssy.trim(),
    newAssy,
    model: row.model.trim(),
    customer,
    cct: cctNum,
    pic: normalizePicName(row.pic),
    volume: row.volume.trim(),
    rfqNo: row.rfqNo.trim(),
    dwgReceived: dwg ? parseDateFlexible(dwg) || dwg : '',
    orderDate: ord ? parseDateFlexible(ord) || ord : todayIso(),
    etdBei: etd ? parseDateFlexible(etd) || etd : '',
    etaBee: eta ? parseDateFlexible(eta) || eta : '',
    totalPo: poNum,
  };
}

interface BatchPasteGridProps {
  rows: BatchRowItem[];
  onChangeRows: (rows: BatchRowItem[]) => void;
}

export function BatchPasteGrid({ rows, onChangeRows }: BatchPasteGridProps) {
  const handleCellChange = (rowIdx: number, key: BatchFieldKey, value: string) => {
    const next = rows.map((r, i) => (i === rowIdx ? { ...r, [key]: value } : r));
    onChangeRows(next);
  };

  const handlePaste = (
    e: ClipboardEvent<HTMLInputElement>,
    startRowIdx: number,
    startColIdx: number
  ) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;
    // Let single-cell paste behave normally if there are no tabs or newlines
    if (!text.includes('\t') && !text.includes('\n')) return;

    e.preventDefault();
    const lines = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .filter((line, idx, arr) => line.trim() !== '' || idx < arr.length - 1);

    const parsedMatrix = lines.map((line) => line.split('\t'));
    if (parsedMatrix.length === 0) return;

    const nextRows = [...rows];
    while (nextRows.length < startRowIdx + parsedMatrix.length) {
      nextRows.push(createEmptyBatchRow());
    }

    parsedMatrix.forEach((cols, rOffset) => {
      const targetIdx = startRowIdx + rOffset;
      const updated: BatchRowItem = { ...nextRows[targetIdx] };
      cols.forEach((rawVal, cOffset) => {
        const colIdx = startColIdx + cOffset;
        if (colIdx >= BATCH_COLUMNS.length) return;
        const colKey = BATCH_COLUMNS[colIdx].key;
        const cleaned = rawVal.trim();
        if (
          (colKey === 'dwgReceived' ||
            colKey === 'orderDate' ||
            colKey === 'etdBei' ||
            colKey === 'etaBee') &&
          cleaned
        ) {
          updated[colKey] = parseDateFlexible(cleaned) || cleaned;
        } else {
          updated[colKey] = cleaned;
        }
      });
      nextRows[targetIdx] = updated;
    });

    onChangeRows(nextRows);
  };

  const nonBlankRows = rows.filter((r) => !isRowBlank(r));
  const validCount = nonBlankRows.filter((r) => batchRowToInput(r) !== null).length;
  const invalidCount = nonBlankRows.length - validCount;

  return (
    <div className="space-y-3">
      {/* Toolbar + hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2 text-[11.5px] text-slate-700">
          <ClipboardPaste className="w-4 h-4 text-orange-600 shrink-0" />
          <span>
            Copy baris dari <strong>Excel / Google Sheets</strong> lalu <strong>Paste (Ctrl+V)</strong> langsung ke sel tabel di bawah. Urutan kolom otomatis menyesuaikan.
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700">
            {validCount} valid
          </span>
          {invalidCount > 0 && (
            <span className="font-mono-tabular text-[11px] font-bold px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700">
              {invalidCount} belum lengkap
            </span>
          )}
          <button
            type="button"
            onClick={() => onChangeRows([...rows, createEmptyBatchRow(), createEmptyBatchRow(), createEmptyBatchRow()])}
            className="h-7 px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            +3 Baris
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeRows([
                createEmptyBatchRow(),
                createEmptyBatchRow(),
                createEmptyBatchRow(),
                createEmptyBatchRow(),
                createEmptyBatchRow(),
              ])
            }
            className="h-7 px-2.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700 cursor-pointer"
          >
            Bersihkan
          </button>
        </div>
      </div>

      {/* Spreadsheet table */}
      <div className="border border-slate-300 rounded-lg overflow-auto max-h-[52vh] bg-white">
        <table className="w-max min-w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-[#0B162C] text-white">
            <tr>
              <th className="sticky left-0 z-20 bg-[#0B162C] px-2 py-2 text-center font-mono-tabular text-[10px] font-bold border-r border-slate-700 w-10">
                #
              </th>
              {BATCH_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className={`px-2 py-2 text-left text-[10.5px] font-bold tracking-wide border-r border-slate-700 whitespace-nowrap ${col.width}`}
                >
                  {col.label}
                </th>
              ))}
              <th className="px-2 py-2 text-center text-[10px] font-bold w-9">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row, rowIdx) => {
              const blank = isRowBlank(row);
              const missingRequired = !blank && (!row.newAssy.trim() || !row.customer.trim());
              return (
                <tr
                  key={row.key}
                  className={missingRequired ? 'bg-red-50/40' : rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}
                >
                  <td
                    className={`sticky left-0 z-10 px-2 py-1 text-center font-mono-tabular text-[11px] font-bold border-r border-slate-200 ${
                      missingRequired ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {rowIdx + 1}
                  </td>
                  {BATCH_COLUMNS.map((col, colIdx) => {
                    const isEmptyReq = missingRequired && col.required && !row[col.key].trim();
                    return (
                      <td
                        key={col.key}
                        className={`p-0 border-r border-slate-200 ${col.width}`}
                      >
                        <input
                          type="text"
                          value={row[col.key]}
                          placeholder={col.placeholder}
                          onChange={(e) => handleCellChange(rowIdx, col.key, e.target.value)}
                          onPaste={(e) => handlePaste(e, rowIdx, colIdx)}
                          className={`w-full h-8 px-2 text-xs bg-transparent outline-none focus:bg-orange-50/70 focus:ring-1 focus:ring-inset focus:ring-orange-500 ${
                            col.mono ? 'font-mono-tabular' : ''
                          } ${isEmptyReq ? 'bg-red-100/70 placeholder:text-red-500' : ''}`}
                        />
                      </td>
                    );
                  })}
                  <td className="px-1 py-1 text-center">
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        const next = rows.filter((_, i) => i !== rowIdx);
                        onChangeRows(next.length > 0 ? next : [createEmptyBatchRow()]);
                      }}
                      title="Hapus baris"
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
