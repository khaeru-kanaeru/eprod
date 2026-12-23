import { NpdProjectInput } from '../types/bei';
import { BatchRowItem, isRowBlank } from '../components/BatchPasteGrid';

export type DraftAutoReason = 'manual' | 'autosave' | 'offline' | 'unload' | 'error';

export interface BeiProjectDraft {
  id: string;
  workspaceId: string;
  mode: 'single' | 'batch';
  form: NpdProjectInput;
  batchRows: BatchRowItem[];
  reason: DraftAutoReason;
  updatedAtMs: number;
}

const storageKey = (workspaceId: string) => `bei_npd_drafts_v1_${workspaceId}`;

export function loadBeiDrafts(workspaceId: string): BeiProjectDraft[] {
  try {
    const raw = window.localStorage.getItem(storageKey(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((d): d is BeiProjectDraft => Boolean(d && typeof d.id === 'string' && d.form))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch {
    return [];
  }
}

function writeBeiDrafts(workspaceId: string, drafts: BeiProjectDraft[]): BeiProjectDraft[] {
  try {
    window.localStorage.setItem(storageKey(workspaceId), JSON.stringify(drafts));
  } catch {
    // ignore storage quota errors gracefully
  }
  return drafts;
}

export function saveBeiDraft(
  workspaceId: string,
  payload: Omit<BeiProjectDraft, 'id' | 'workspaceId' | 'updatedAtMs'> & { id?: string }
): { drafts: BeiProjectDraft[]; saved: BeiProjectDraft } {
  const existing = loadBeiDrafts(workspaceId);
  const id = payload.id || `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const saved: BeiProjectDraft = {
    id,
    workspaceId,
    mode: payload.mode,
    form: payload.form,
    batchRows: payload.batchRows,
    reason: payload.reason,
    updatedAtMs: Date.now(),
  };

  const next = [saved, ...existing.filter((d) => d.id !== id)].slice(0, 30);
  return { drafts: writeBeiDrafts(workspaceId, next), saved };
}

export function deleteBeiDraft(workspaceId: string, draftId: string): BeiProjectDraft[] {
  const next = loadBeiDrafts(workspaceId).filter((d) => d.id !== draftId);
  return writeBeiDrafts(workspaceId, next);
}

export function hasDraftableInput(
  mode: 'single' | 'batch',
  form: NpdProjectInput,
  batchRows: BatchRowItem[]
): boolean {
  if (mode === 'batch') {
    return batchRows.some((r) => !isRowBlank(r));
  }
  return Boolean(
    form.customer.trim() ||
      form.model.trim() ||
      form.newAssy.trim() ||
      form.oldAssy.trim() ||
      form.cct > 0 ||
      form.pic.trim() ||
      form.volume.trim() ||
      form.rfqNo.trim() ||
      form.totalPo > 0 ||
      form.etdBei.trim() ||
      form.etaBee.trim()
  );
}

export function draftReasonLabel(reason: DraftAutoReason): string {
  if (reason === 'offline') return 'Auto-Draf (Koneksi Putus)';
  if (reason === 'unload') return 'Auto-Draf (Keluar Mendadak)';
  if (reason === 'error') return 'Auto-Draf (Gagal Kirim)';
  if (reason === 'autosave') return 'Tersimpan Otomatis';
  return 'Draf Manual';
}
