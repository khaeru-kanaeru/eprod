import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  History,
  Layers,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { ThreadMessage, Ticket, TicketAuditAction, TicketAuditLog } from '../types/ngflow';
import { subscribeTicketAuditLogs } from '../services/firestoreService';
import { formatDateTimeShort } from '../utils/ngflow';
import {
  getAuditActionLabel,
  mergeAuditLogs,
  synthesizeHistoricalAuditLogs,
} from '../utils/slaAndExport';

interface TicketAuditTimelineProps {
  workspaceId: string;
  ticket: Ticket;
  messages?: ThreadMessage[];
  defaultExpanded?: boolean;
}

function getActionIcon(action: TicketAuditAction) {
  switch (action) {
    case 'ticket_created':
      return <FileText className="h-3.5 w-3.5 text-[#1A56DB]" />;
    case 'need_info_requested':
    case 'customer_replied':
    case 'ticket_reopened':
      return <MessageSquare className="h-3.5 w-3.5 text-[#D97706]" />;
    case 'sections_updated':
    case 'admin_pending_toggled':
      return <Layers className="h-3.5 w-3.5 text-slate-700" />;
    case 'pic_section_updated':
      return <Wrench className="h-3.5 w-3.5 text-[#0F766E]" />;
    case 'ticket_validated':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />;
    case 'ticket_auto_validated':
      return <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />;
    case 'ticket_trashed':
      return <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />;
    case 'ticket_restored':
      return <RotateCcw className="h-3.5 w-3.5 text-[#1A56DB]" />;
    default:
      return <Clock className="h-3.5 w-3.5 text-slate-500" />;
  }
}

function getRoleLabel(role: TicketAuditLog['actorRole']): string {
  if (role === 'produksi') return 'Customer';
  if (role === 'engineering') return 'Admin ENG';
  if (role === 'pic_eng') return 'PIC ENG';
  return 'Sistem';
}

export const TicketAuditTimeline: React.FC<TicketAuditTimelineProps> = ({
  workspaceId,
  ticket,
  messages = [],
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [persistedLogs, setPersistedLogs] = useState<TicketAuditLog[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!workspaceId || !ticket.id) {
      setPersistedLogs([]);
      return;
    }
    setLoading(true);
    const unsub = subscribeTicketAuditLogs(
      workspaceId,
      ticket.id,
      (logs) => {
        setPersistedLogs(logs);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return () => unsub();
  }, [workspaceId, ticket.id]);

  const timeline = useMemo(() => {
    const synthesized = synthesizeHistoricalAuditLogs(ticket, messages);
    return mergeAuditLogs(persistedLogs, synthesized);
  }, [persistedLogs, ticket, messages]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50/70"
      >
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 shrink-0 text-slate-500" />
          <span className="text-[12.5px] font-bold text-slate-900">
            Riwayat Audit Perubahan Status &amp; Section
          </span>
          <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
            · {timeline.length} aktivitas
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <span>{expanded ? 'Sembunyikan' : 'Lihat Riwayat'}</span>
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 px-4 py-3.5">
          {loading && timeline.length === 0 ? (
            <p className="text-[12px] text-slate-500">Memuat riwayat aktivitas...</p>
          ) : timeline.length === 0 ? (
            <p className="text-[12px] text-slate-500">Belum ada catatan aktivitas.</p>
          ) : (
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {timeline.map((entry) => (
                <li key={entry.id} className="relative">
                  <span className="absolute -left-[22px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white">
                    {getActionIcon(entry.action)}
                  </span>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-1.5 text-[12px]">
                      <span className="font-semibold text-slate-900">
                        {entry.summary || getAuditActionLabel(entry.action)}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] font-medium text-slate-600">
                        {entry.actorName} ({getRoleLabel(entry.actorRole)})
                      </span>
                    </div>
                    <time className="font-mono-tabular text-[11px] text-slate-500">
                      {formatDateTimeShort(entry.occurredAtMs)}
                    </time>
                  </div>
                  {entry.detail && (
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-slate-600">
                      {entry.detail}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
};
