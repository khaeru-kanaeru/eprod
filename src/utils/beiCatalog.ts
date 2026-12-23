import { ProjectRecord } from '../types/bei';

export interface CatalogRow {
  plant: string;
  requestType: string;
  changeType: string;
  customer: string;
  model: string;
  newAssy: string;
  oldAssy: string;
  cct: string;
  pic: string;
  volume: string;
  rfqNo: string;
  totalPo: string;
}

export function projectToCatalogRow(p: ProjectRecord): CatalogRow {
  return {
    plant: p.plant,
    requestType: p.requestType,
    changeType: p.changeType,
    customer: p.customer,
    model: p.model,
    newAssy: p.newAssy,
    oldAssy: p.oldAssy,
    cct: p.cct > 0 ? String(p.cct) : '',
    pic: p.pic,
    volume: p.volume,
    rfqNo: p.rfqNo,
    totalPo: p.totalPo > 0 ? String(p.totalPo) : '',
  };
}

export interface SuggestOption {
  value: string;
  count: number;
}

/**
 * Computes cascading value suggestions with exact occurrence counts across
 * actual Firestore project records.
 */
export function buildSuggestOptions(
  rows: CatalogRow[],
  key: keyof CatalogRow,
  query: string,
  limitCount = 40
): SuggestOption[] {
  const counts = new Map<string, number>();
  for (let i = 0; i < rows.length; i += 1) {
    const raw = (rows[i][key] || '').trim();
    if (!raw || raw === '-' || raw === '—') continue;
    counts.set(raw, (counts.get(raw) || 0) + 1);
  }

  const q = query.trim().toLowerCase();
  const list: SuggestOption[] = [];
  counts.forEach((count, value) => {
    if (!q || value.toLowerCase().includes(q)) {
      list.push({ value, count });
    }
  });

  list.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.value.localeCompare(b.value);
  });

  return list.slice(0, limitCount);
}
