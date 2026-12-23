import type {
  SlaConfig,
  SlaEvaluation,
  ThreadMessage,
  Ticket,
  TicketAuditAction,
  TicketAuditLog,
  TicketPriority,
  TicketSortMode,
  Role,
} from '../types/ngflow';
import {
  computeAdminMonitoringStatus,
  formatDateTimeShort,
  getAdminMonitoringStatusLabel,
  getEngSectionLabel,
  getPriorityMeta,
  getPriorityWeight,
  getSectionTaskStatusLabel,
  getTicketSectionProgress,
} from './ngflow';

export const DEFAULT_SLA_CONFIG: SlaConfig = {
  critical: { responseMinutes: 15, resolveMinutes: 120 },
  high: { responseMinutes: 30, resolveMinutes: 240 },
  normal: { responseMinutes: 60, resolveMinutes: 480 },
  warningThresholdPct: 75,
};

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function normalizeSlaConfig(raw?: Partial<SlaConfig> | null): SlaConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SLA_CONFIG };
  const normalizeTarget = (
    item: Partial<{ responseMinutes: number; resolveMinutes: number }> | undefined,
    fallback: { responseMinutes: number; resolveMinutes: number }
  ) => {
    const responseMinutes = clampInt(item?.responseMinutes, 5, 1440, fallback.responseMinutes);
    const resolveMinutes = clampInt(
      item?.resolveMinutes,
      Math.max(responseMinutes, 15),
      10080,
      fallback.resolveMinutes
    );
    return { responseMinutes, resolveMinutes };
  };

  return {
    critical: normalizeTarget(raw.critical, DEFAULT_SLA_CONFIG.critical),
    high: normalizeTarget(raw.high, DEFAULT_SLA_CONFIG.high),
    normal: normalizeTarget(raw.normal, DEFAULT_SLA_CONFIG.normal),
    warningThresholdPct: clampInt(raw.warningThresholdPct, 50, 95, DEFAULT_SLA_CONFIG.warningThresholdPct),
  };
}

function getSlaStorageKey(workspaceId: string): string {
  return `ngflow_sla_config_v1_${workspaceId || 'default'}`;
}

export function loadSlaConfig(workspaceId: string): SlaConfig {
  try {
    const raw = localStorage.getItem(getSlaStorageKey(workspaceId));
    if (!raw) return normalizeSlaConfig(DEFAULT_SLA_CONFIG);
    return normalizeSlaConfig(JSON.parse(raw) as Partial<SlaConfig>);
  } catch {
    return normalizeSlaConfig(DEFAULT_SLA_CONFIG);
  }
}

export function saveSlaConfig(workspaceId: string, config: SlaConfig): SlaConfig {
  const normalized = normalizeSlaConfig(config);
  try {
    localStorage.setItem(getSlaStorageKey(workspaceId), JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

export function formatMinutesShort(minutes: number): string {
  const mins = Math.max(0, Math.round(minutes));
  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours}j ${remMins}m` : `${hours}j`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}h ${remHours}j` : `${days}h`;
}

export function getFirstEngResponseMs(ticket: Ticket): number | null {
  const candidates = [
    ticket.engViewedAtMs,
    ticket.revisionRequestedAtMs,
    ticket.affectedSectionsUpdatedAtMs,
    ticket.validatedAtMs,
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= ticket.reportedAtMs);

  if (candidates.length === 0) return null;
  return Math.min(...candidates);
}

export function evaluateTicketSla(
  ticket: Ticket,
  config: SlaConfig,
  nowMs: number = Date.now()
): SlaEvaluation {
  const priority: TicketPriority =
    ticket.priority === 'critical' || ticket.priority === 'high' ? ticket.priority : 'normal';
  const target = config[priority] || DEFAULT_SLA_CONFIG.normal;

  const firstEngMs = getFirstEngResponseMs(ticket);
  const responseMinutes =
    firstEngMs !== null ? Math.max(0, Math.round((firstEngMs - ticket.reportedAtMs) / 60000)) : null;

  const isSolved = ticket.status === 'solved';
  const endMs = isSolved && ticket.validatedAtMs ? ticket.validatedAtMs : Math.max(nowMs, ticket.reportedAtMs);
  const elapsedMinutes = Math.max(0, Math.round((endMs - ticket.reportedAtMs) / 60000));
  const resolveMinutes = isSolved && ticket.validatedAtMs ? elapsedMinutes : null;
  const progressPct = Math.min(100, Math.round((elapsedMinutes / Math.max(1, target.resolveMinutes)) * 100));

  if (isSolved) {
    const breachMinutes = Math.max(0, elapsedMinutes - target.resolveMinutes);
    const breached = breachMinutes > 0;
    return {
      state: breached ? 'overdue' : 'met',
      isActiveOverdue: false,
      isResponseOverdue: responseMinutes !== null && responseMinutes > target.responseMinutes,
      responseMinutes,
      resolveMinutes,
      elapsedMinutes,
      targetResponseMinutes: target.responseMinutes,
      targetResolveMinutes: target.resolveMinutes,
      breachMinutes,
      remainingMinutes: 0,
      progressPct,
      shortLabel: breached ? `Solve +${formatMinutesShort(breachMinutes)}` : 'Sesuai SLA',
      urgencyRank: breached ? 10 : 0,
    };
  }

  const isResponseOverdue = responseMinutes === null && elapsedMinutes > target.responseMinutes;

  if (elapsedMinutes > target.resolveMinutes) {
    const breachMinutes = elapsedMinutes - target.resolveMinutes;
    return {
      state: 'overdue',
      isActiveOverdue: true,
      isResponseOverdue,
      responseMinutes,
      resolveMinutes: null,
      elapsedMinutes,
      targetResponseMinutes: target.responseMinutes,
      targetResolveMinutes: target.resolveMinutes,
      breachMinutes,
      remainingMinutes: 0,
      progressPct: 100,
      shortLabel: `Overdue +${formatMinutesShort(breachMinutes)}`,
      urgencyRank: 1_000_000 + breachMinutes,
    };
  }

  if (isResponseOverdue) {
    const respBreach = elapsedMinutes - target.responseMinutes;
    const remainingMinutes = Math.max(0, target.resolveMinutes - elapsedMinutes);
    return {
      state: 'overdue',
      isActiveOverdue: true,
      isResponseOverdue: true,
      responseMinutes: null,
      resolveMinutes: null,
      elapsedMinutes,
      targetResponseMinutes: target.responseMinutes,
      targetResolveMinutes: target.resolveMinutes,
      breachMinutes: respBreach,
      remainingMinutes,
      progressPct,
      shortLabel: `Respon +${formatMinutesShort(respBreach)}`,
      urgencyRank: 500_000 + respBreach,
    };
  }

  const remainingMinutes = Math.max(0, target.resolveMinutes - elapsedMinutes);
  const warningAt = Math.round((target.resolveMinutes * config.warningThresholdPct) / 100);
  if (elapsedMinutes >= warningAt) {
    return {
      state: 'warning',
      isActiveOverdue: false,
      isResponseOverdue: false,
      responseMinutes,
      resolveMinutes: null,
      elapsedMinutes,
      targetResponseMinutes: target.responseMinutes,
      targetResolveMinutes: target.resolveMinutes,
      breachMinutes: 0,
      remainingMinutes,
      progressPct,
      shortLabel: `Sisa ${formatMinutesShort(remainingMinutes)}`,
      urgencyRank: 100_000 + elapsedMinutes,
    };
  }

  return {
    state: 'on_track',
    isActiveOverdue: false,
    isResponseOverdue: false,
    responseMinutes,
    resolveMinutes: null,
    elapsedMinutes,
    targetResponseMinutes: target.responseMinutes,
    targetResolveMinutes: target.resolveMinutes,
    breachMinutes: 0,
    remainingMinutes,
    progressPct,
    shortLabel: `Sisa ${formatMinutesShort(remainingMinutes)}`,
    urgencyRank: 1_000 + elapsedMinutes,
  };
}

export function sortTicketsByMode(
  tickets: Ticket[],
  mode: TicketSortMode,
  slaConfig: SlaConfig,
  nowMs: number,
  _role?: Role,
  _openedUnreadAnchorId?: string | null
): Ticket[] {
  if (mode === 'default') {
    return [...tickets];
  }

  const copy = [...tickets];

  if (mode === 'newest') {
    return copy.sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  }

  if (mode === 'sla_overdue') {
    return copy.sort((a, b) => {
      const aOpen = a.status !== 'solved' ? 1 : 0;
      const bOpen = b.status !== 'solved' ? 1 : 0;
      if (aOpen !== bOpen) return bOpen - aOpen;

      const slaA = evaluateTicketSla(a, slaConfig, nowMs);
      const slaB = evaluateTicketSla(b, slaConfig, nowMs);
      if (slaA.urgencyRank !== slaB.urgencyRank) return slaB.urgencyRank - slaA.urgencyRank;

      const pDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
      if (pDiff !== 0) return pDiff;
      return b.lastMessageAtMs - a.lastMessageAtMs;
    });
  }

  // priority mode
  return copy.sort((a, b) => {
    const aOpen = a.status !== 'solved' ? 1 : 0;
    const bOpen = b.status !== 'solved' ? 1 : 0;
    if (aOpen !== bOpen) return bOpen - aOpen;

    const pDiff = getPriorityWeight(b.priority) - getPriorityWeight(a.priority);
    if (pDiff !== 0) return pDiff;

    const slaA = evaluateTicketSla(a, slaConfig, nowMs);
    const slaB = evaluateTicketSla(b, slaConfig, nowMs);
    if (slaA.urgencyRank !== slaB.urgencyRank) return slaB.urgencyRank - slaA.urgencyRank;
    return b.lastMessageAtMs - a.lastMessageAtMs;
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection in spreadsheet apps without altering plain negative numbers
  if (/^[=+@\t\r]|^-(?![0-9]+(\.[0-9]+)?$)/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getTicketStatusLabel(status: Ticket['status']): string {
  if (status === 'solved') return 'Solved';
  if (status === 'need_info') return 'Need Info';
  return 'Menunggu Validasi';
}

export function buildFilteredTicketsCsv(
  tickets: Ticket[],
  slaConfig: SlaConfig,
  nowMs: number = Date.now()
): string {
  const headers = [
    'ID Tiket',
    'Dept',
    'No. Assy',
    'No. CCT',
    'WP',
    'Prioritas',
    'Kategori NG',
    'Pelapor (Customer)',
    'Waktu Lapor',
    'Status Validasi',
    'Status Monitoring Section',
    'Total Section Terdampak',
    'Section Close',
    'Daftar Section Terdampak',
    'Detail Status & Remarks PIC ENG',
    'Lead Time Respon ENG (Menit)',
    'Lead Time Solve / Elapsed (Menit)',
    'Target SLA Solve (Menit)',
    'Status SLA',
    'Keterlambatan SLA (Menit)',
    'PIC Admin ENG',
    'Keluhan NG',
    'Solusi / Validasi ENG',
    'Waktu Solved',
  ];

  const rows = tickets.map((t) => {
    const sla = evaluateTicketSla(t, slaConfig, nowMs);
    const monStatus = computeAdminMonitoringStatus(t);
    const prog = getTicketSectionProgress(t);
    const affected = t.affectedSections || [];

    const sectionListStr = affected.map((sec) => getEngSectionLabel(sec)).join('; ');
    const sectionDetailsStr = affected
      .map((sec) => {
        const st = t.sectionStates?.[sec];
        const statusLabel = getSectionTaskStatusLabel(st?.status || 'open');
        const pic = st?.picName ? `PIC: ${st.picName}` : 'PIC: -';
        const note = st?.note?.trim()
          ? `Remarks: ${st.note.trim()}`
          : st?.pendingReason?.trim()
            ? `Kendala: ${st.pendingReason.trim()}`
            : '';
        return `[${getEngSectionLabel(sec)} | ${statusLabel} | ${pic}${note ? ` | ${note}` : ''}]`;
      })
      .join(' ; ');

    return [
      t.id,
      t.prodDept,
      t.assyNo,
      t.cctNo,
      t.wpNo || '',
      getPriorityMeta(t.priority).fullLabel,
      (t.tags || []).join('; '),
      t.prodPic,
      formatDateTimeShort(t.reportedAtMs),
      getTicketStatusLabel(t.status),
      getAdminMonitoringStatusLabel(monStatus),
      prog.total,
      prog.closed,
      sectionListStr,
      sectionDetailsStr,
      sla.responseMinutes !== null ? sla.responseMinutes : '',
      sla.resolveMinutes !== null ? sla.resolveMinutes : sla.elapsedMinutes,
      sla.targetResolveMinutes,
      sla.shortLabel,
      sla.breachMinutes,
      t.engPic || '',
      t.rawText.replace(/\s+/g, ' ').trim(),
      (t.engSolution || '').replace(/\s+/g, ' ').trim(),
      t.validatedAtMs ? formatDateTimeShort(t.validatedAtMs) : '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  // Prepend UTF-8 BOM for seamless Microsoft Excel opening
  return `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
}

export function exportFilteredTicketsToCsv(
  tickets: Ticket[],
  slaConfig: SlaConfig,
  nowMs: number,
  options: { workspaceName?: string; scopeLabel?: string }
): { filename: string; rowCount: number } {
  const csv = buildFilteredTicketsCsv(tickets, slaConfig, nowMs);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const d = new Date(nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const cleanScope = (options.scopeLabel || 'report')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const cleanWs = (options.workspaceName || 'endoc')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);

  const filename = `ENDOC_${cleanWs}_${cleanScope}_${stamp}.csv`;
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return { filename, rowCount: tickets.length };
}

export function getAuditActionLabel(action: TicketAuditAction): string {
  switch (action) {
    case 'ticket_created':
      return 'Laporan NG Dibuat';
    case 'need_info_requested':
      return 'Admin ENG Minta Klarifikasi';
    case 'customer_replied':
      return 'Customer Mengirim Balasan';
    case 'ticket_reopened':
      return 'Thread Dibuka Kembali';
    case 'sections_updated':
      return 'Section Terdampak Diperbarui';
    case 'admin_pending_toggled':
      return 'Status Pending Monitoring Diubah';
    case 'pic_section_updated':
      return 'Update Status PIC Section';
    case 'ticket_validated':
      return 'Validasi ENG (Solved)';
    case 'ticket_auto_validated':
      return 'Auto-Validasi (Semua Section Close)';
    case 'ticket_trashed':
      return 'Dipindahkan ke Sampah';
    case 'ticket_restored':
      return 'Dipulihkan dari Sampah';
    default:
      return 'Aktivitas Tiket';
  }
}

export function synthesizeHistoricalAuditLogs(
  ticket: Ticket,
  messages: ThreadMessage[] = []
): TicketAuditLog[] {
  const logs: TicketAuditLog[] = [
    {
      id: `synth-created-${ticket.id}`,
      workspaceId: ticket.workspaceId,
      ticketId: ticket.id,
      action: 'ticket_created',
      actorRole: 'produksi',
      actorName: ticket.prodPic || 'Customer',
      summary: `Laporan NG dibuat untuk Assy ${ticket.assyNo} / CCT ${ticket.cctNo}`,
      detail: `Dept ${ticket.prodDept} · Prioritas ${getPriorityMeta(ticket.priority).fullLabel}${
        ticket.tags?.length ? ` · Kategori: ${ticket.tags.join(', ')}` : ''
      }`,
      occurredAtMs: ticket.reportedAtMs,
      isSynthesized: true,
    },
  ];

  // Messages-derived events (skip initial report message)
  for (const msg of messages) {
    if (msg.kind === 'report') continue;
    if (msg.kind === 'need_info') {
      logs.push({
        id: `synth-msg-${msg.id}`,
        workspaceId: ticket.workspaceId,
        ticketId: ticket.id,
        action: 'need_info_requested',
        actorRole: 'engineering',
        actorName: msg.senderName || 'Admin ENG',
        summary: 'Admin ENG meminta klarifikasi ke Customer',
        detail: msg.body.slice(0, 240),
        occurredAtMs: msg.sentAtMs,
        isSynthesized: true,
      });
    } else if (msg.kind === 'reply') {
      logs.push({
        id: `synth-msg-${msg.id}`,
        workspaceId: ticket.workspaceId,
        ticketId: ticket.id,
        action: msg.isRevision ? 'customer_replied' : 'ticket_reopened',
        actorRole: 'produksi',
        actorName: msg.senderName || ticket.prodPic || 'Customer',
        summary: msg.isRevision
          ? 'Customer mengirim balasan klarifikasi'
          : 'Customer mengirim lanjutan / membuka kembali thread',
        detail: msg.body.slice(0, 240),
        occurredAtMs: msg.sentAtMs,
        isSynthesized: true,
      });
    } else if (msg.kind === 'solution') {
      const isAuto = msg.senderName.toLowerCase().includes('pic eng');
      logs.push({
        id: `synth-msg-${msg.id}`,
        workspaceId: ticket.workspaceId,
        ticketId: ticket.id,
        action: isAuto ? 'ticket_auto_validated' : 'ticket_validated',
        actorRole: isAuto ? 'pic_eng' : 'engineering',
        actorName: msg.senderName || ticket.engPic || 'Admin ENG',
        summary: isAuto
          ? 'Validasi otomatis terkirim setelah semua section Close'
          : 'Admin ENG mengirim validasi & menutup tiket (Solved)',
        detail: msg.body.slice(0, 240),
        occurredAtMs: msg.sentAtMs,
        isSynthesized: true,
      });
    }
  }

  // Fallback if messages weren't passed (e.g., Monitoring modal before messages load)
  if (messages.length === 0) {
    if (ticket.revisionNote && ticket.revisionRequestedAtMs) {
      logs.push({
        id: `synth-rev-${ticket.id}`,
        workspaceId: ticket.workspaceId,
        ticketId: ticket.id,
        action: 'need_info_requested',
        actorRole: 'engineering',
        actorName: ticket.revisionRequestedBy || 'Admin ENG',
        summary: 'Admin ENG meminta klarifikasi ke Customer',
        detail: ticket.revisionNote.slice(0, 240),
        occurredAtMs: ticket.revisionRequestedAtMs,
        isSynthesized: true,
      });
    }
    if (ticket.status === 'solved' && ticket.validatedAtMs) {
      const isAuto = (ticket.engPic || '').toLowerCase().includes('pic eng');
      logs.push({
        id: `synth-solved-${ticket.id}`,
        workspaceId: ticket.workspaceId,
        ticketId: ticket.id,
        action: isAuto ? 'ticket_auto_validated' : 'ticket_validated',
        actorRole: isAuto ? 'pic_eng' : 'engineering',
        actorName: ticket.engPic || 'Admin ENG',
        summary: isAuto
          ? 'Validasi otomatis terkirim setelah semua section Close'
          : 'Admin ENG mengirim validasi & menutup tiket (Solved)',
        detail: (ticket.engSolution || '').slice(0, 240),
        occurredAtMs: ticket.validatedAtMs,
        isSynthesized: true,
      });
    }
  }

  if (ticket.affectedSectionsUpdatedAtMs && ticket.affectedSections.length > 0) {
    logs.push({
      id: `synth-sec-assign-${ticket.id}`,
      workspaceId: ticket.workspaceId,
      ticketId: ticket.id,
      action: 'sections_updated',
      actorRole: 'engineering',
      actorName: ticket.affectedSectionsBy || 'Admin ENG',
      summary: `Menetapkan ${ticket.affectedSections.length} section terdampak`,
      detail: ticket.affectedSections.map((s) => getEngSectionLabel(s)).join(', '),
      occurredAtMs: ticket.affectedSectionsUpdatedAtMs,
      isSynthesized: true,
    });
  }

  for (const sec of ticket.affectedSections || []) {
    const st = ticket.sectionStates?.[sec];
    if (!st || !st.updatedAtMs) continue;
    if (st.status === 'open' && !st.note && !st.picName) continue;
    const statusLabel = getSectionTaskStatusLabel(st.status);
    const notePreview = st.note?.trim() || st.pendingReason?.trim() || '';
    logs.push({
      id: `synth-sec-${ticket.id}-${sec}`,
      workspaceId: ticket.workspaceId,
      ticketId: ticket.id,
      action: 'pic_section_updated',
      actorRole: 'pic_eng',
      actorName: st.picName || `PIC ${getEngSectionLabel(sec)}`,
      summary: `${getEngSectionLabel(sec)} → ${statusLabel}`,
      detail: notePreview ? notePreview.slice(0, 240) : `Status section diperbarui menjadi ${statusLabel}`,
      occurredAtMs: st.closedAtMs || st.updatedAtMs,
      isSynthesized: true,
    });
  }

  if (ticket.isDeleted && ticket.deletedAtMs) {
    logs.push({
      id: `synth-trash-${ticket.id}`,
      workspaceId: ticket.workspaceId,
      ticketId: ticket.id,
      action: 'ticket_trashed',
      actorRole: 'engineering',
      actorName: 'Admin ENG',
      summary: 'Tiket dipindahkan ke Sampah',
      detail: '',
      occurredAtMs: ticket.deletedAtMs,
      isSynthesized: true,
    });
  }

  return logs;
}

export function mergeAuditLogs(
  persisted: TicketAuditLog[],
  synthesized: TicketAuditLog[]
): TicketAuditLog[] {
  const combined: TicketAuditLog[] = [...persisted];

  for (const synth of synthesized) {
    const isDuplicate = persisted.some((p) => {
      if (p.action !== synth.action) return false;
      return Math.abs(p.occurredAtMs - synth.occurredAtMs) <= 120_000;
    });
    if (!isDuplicate) {
      combined.push(synth);
    }
  }

  return combined.sort((a, b) => b.occurredAtMs - a.occurredAtMs);
}
