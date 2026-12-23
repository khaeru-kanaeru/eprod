import {
  Check,
  CheckCheck,
  CheckCircle2,
  Eye,
  Mail,
  Reply,
  Send,
  Trash2,
} from 'lucide-react';
import { Role, Ticket } from '../types/ngflow';
import { formatDateTime } from '../utils/ngflow';

export interface DeliveryStatusDescriptor {
  code:
    | 'trashed'
    | 'newly_sent'
    | 'reply_sent'
    | 'seen_by_eng'
    | 'replied_need_info_unread'
    | 'replied_need_info_seen'
    | 'solution_unread'
    | 'solved_seen'
    | 'eng_new_incoming'
    | 'eng_new_reply'
    | 'eng_seen_unreplied'
    | 'eng_replied_unseen'
    | 'eng_replied_seen'
    | 'eng_solution_unseen'
    | 'eng_solution_seen';
  label: string;
  compactLabel: string;
  tooltip: string;
  tone: 'slate' | 'orange' | 'blue' | 'amber' | 'emerald' | 'red';
  isUnreadAlert?: boolean;
  icon: 'check' | 'check-double' | 'eye' | 'reply' | 'send' | 'mail' | 'solved' | 'trash';
}

export function getMessageDeliveryStatus(ticket: Ticket, role: Role): DeliveryStatusDescriptor {
  if (ticket.isDeleted) {
    return {
      code: 'trashed',
      label: 'Di Kotak Sampah',
      compactLabel: 'Sampah',
      tooltip: ticket.deletedAtMs
        ? `Dipindahkan ke Kotak Sampah pada ${formatDateTime(ticket.deletedAtMs)}`
        : 'Berada di Kotak Sampah',
      tone: 'red',
      icon: 'trash',
    };
  }

  if (role === 'produksi') {
    if (ticket.status === 'solved') {
      if (ticket.unreadForProd || !ticket.prodReceivedAtMs) {
        return {
          code: 'solution_unread',
          label: 'SOLUSI BARU · BELUM DILIHAT',
          compactLabel: 'SOLUSI BARU',
          tooltip: ticket.validatedAtMs
            ? `Engineering mengirim solusi pada ${formatDateTime(ticket.validatedAtMs)} (belum dilihat Customer)`
            : 'Solusi Engineering baru masuk dan belum dilihat',
          tone: 'emerald',
          isUnreadAlert: true,
          icon: 'solved',
        };
      }
      return {
        code: 'solved_seen',
        label: 'Solved · Sudah Dilihat',
        compactLabel: 'Solved · Dilihat',
        tooltip: `Solusi Engineering sudah dilihat Customer pada ${formatDateTime(ticket.prodReceivedAtMs)}`,
        tone: 'emerald',
        icon: 'check-double',
      };
    }

    if (ticket.status === 'need_info') {
      if (ticket.unreadForProd) {
        return {
          code: 'replied_need_info_unread',
          label: 'BALASAN ENG BARU · BELUM DILIHAT',
          compactLabel: 'BALASAN BARU',
          tooltip: ticket.revisionRequestedAtMs
            ? `Engineering membalas & meminta info tambahan pada ${formatDateTime(ticket.revisionRequestedAtMs)} (belum dilihat)`
            : 'Engineering meminta info tambahan (belum dilihat)',
          tone: 'orange',
          isUnreadAlert: true,
          icon: 'reply',
        };
      }
      return {
        code: 'replied_need_info_seen',
        label: 'Dibalas Eng · Sudah Dilihat',
        compactLabel: 'Dibalas Eng · Dilihat',
        tooltip: 'Balasan permintaan info dari Engineering sudah dilihat, menunggu balasan Customer',
        tone: 'amber',
        icon: 'eye',
      };
    }

    if (ticket.engViewedAtMs && !ticket.unreadForEng) {
      return {
        code: 'seen_by_eng',
        label: 'Sudah Dilihat Eng',
        compactLabel: 'Dilihat Eng',
        tooltip: `Engineering sudah membuka pesan ini pada ${formatDateTime(ticket.engViewedAtMs)} dan belum membalas`,
        tone: 'blue',
        icon: 'eye',
      };
    }

    if (ticket.messageCount > 1) {
      return {
        code: 'reply_sent',
        label: 'Balasan Terkirim · Belum Dilihat Eng',
        compactLabel: 'Balasan Terkirim',
        tooltip: `Balasan Customer dikirim pada ${formatDateTime(ticket.lastMessageAtMs)} (belum dilihat Engineering)`,
        tone: 'orange',
        icon: 'send',
      };
    }

    return {
      code: 'newly_sent',
      label: 'Baru Dikirim · Belum Dilihat Eng',
      compactLabel: 'Baru Dikirim',
      tooltip: `Pesan NG dikirim pada ${formatDateTime(ticket.reportedAtMs)} (belum dilihat Engineering)`,
      tone: 'orange',
      icon: 'send',
    };
  }

  // role === 'engineering'
  if (ticket.status === 'solved') {
    if (ticket.prodReceivedAtMs && !ticket.unreadForProd) {
      return {
        code: 'eng_solution_seen',
        label: 'Solusi Dilihat Customer',
        compactLabel: 'Dilihat Cust',
        tooltip: `Solusi Engineering sudah dilihat/diterima Customer pada ${formatDateTime(ticket.prodReceivedAtMs)}`,
        tone: 'emerald',
        icon: 'check-double',
      };
    }
    return {
      code: 'eng_solution_unseen',
      label: 'Solusi Terkirim · Belum Dilihat Cust',
      compactLabel: 'Solusi Terkirim',
      tooltip: ticket.validatedAtMs
        ? `Solusi dikirim pada ${formatDateTime(ticket.validatedAtMs)}, belum dibuka Customer`
        : 'Solusi sudah dikirim, belum dilihat Customer',
      tone: 'blue',
      icon: 'send',
    };
  }

  if (ticket.status === 'need_info') {
    if (!ticket.unreadForProd) {
      return {
        code: 'eng_replied_seen',
        label: 'Dibalas · Dilihat Customer',
        compactLabel: 'Dibalas · Dilihat',
        tooltip: 'Permintaan info Engineering sudah dilihat oleh Customer, menunggu balasan',
        tone: 'amber',
        icon: 'check-double',
      };
    }
    return {
      code: 'eng_replied_unseen',
      label: 'Dibalas · Belum Dilihat Cust',
      compactLabel: 'Dibalas · Terkirim',
      tooltip: ticket.revisionRequestedAtMs
        ? `Balasan permintaan info dikirim pada ${formatDateTime(ticket.revisionRequestedAtMs)}, belum dilihat Customer`
        : 'Balasan dikirim, belum dilihat Customer',
      tone: 'amber',
      icon: 'reply',
    };
  }

  if (ticket.unreadForEng) {
    if (ticket.messageCount > 1) {
      return {
        code: 'eng_new_reply',
        label: 'BALASAN BARU · BELUM DILIHAT',
        compactLabel: 'BALASAN BARU',
        tooltip: `Balasan/klarifikasi Customer masuk pada ${formatDateTime(ticket.lastMessageAtMs)} (belum dilihat Engineering)`,
        tone: 'blue',
        isUnreadAlert: true,
        icon: 'reply',
      };
    }
    return {
      code: 'eng_new_incoming',
      label: 'PESAN BARU MASUK · BELUM DILIHAT',
      compactLabel: 'PESAN BARU',
      tooltip: `Laporan NG baru dikirim Customer pada ${formatDateTime(ticket.reportedAtMs)} (belum dilihat Engineering)`,
      tone: 'blue',
      isUnreadAlert: true,
      icon: 'mail',
    };
  }

  return {
    code: 'eng_seen_unreplied',
    label: 'Sudah Dilihat · Belum Dibalas',
    compactLabel: 'Sudah Dilihat',
    tooltip: ticket.engViewedAtMs
      ? `Sudah dilihat Engineering pada ${formatDateTime(ticket.engViewedAtMs)}, belum dibalas/divalidasi`
      : 'Sudah dilihat Engineering, menunggu validasi/balasan',
    tone: 'slate',
    icon: 'eye',
  };
}

const TEXT_TONE_CLASS: Record<DeliveryStatusDescriptor['tone'], string> = {
  slate: 'text-slate-600 bg-slate-100/80 border-slate-200/90',
  orange: 'text-orange-800 bg-orange-50/90 border-orange-200/90',
  blue: 'text-blue-800 bg-sky-50/90 border-blue-200/90',
  amber: 'text-amber-900 bg-amber-50/90 border-amber-200/90',
  emerald: 'text-emerald-800 bg-emerald-50/90 border-emerald-200/90',
  red: 'text-red-800 bg-red-50/90 border-red-200/90',
};

const UNREAD_ALERT_BADGE_CLASS: Record<DeliveryStatusDescriptor['tone'], string> = {
  slate: 'bg-slate-800 text-white ring-2 ring-slate-300/80 shadow-sm',
  orange:
    'bg-gradient-to-r from-orange-600 to-amber-500 text-white ring-2 ring-orange-300/90 shadow-sm shadow-orange-500/30',
  blue:
    'bg-gradient-to-r from-blue-600 to-indigo-600 text-white ring-2 ring-sky-300/90 shadow-sm shadow-blue-500/30',
  amber:
    'bg-gradient-to-r from-amber-600 to-orange-500 text-white ring-2 ring-amber-300/90 shadow-sm shadow-amber-500/30',
  emerald:
    'bg-gradient-to-r from-emerald-600 to-teal-600 text-white ring-2 ring-emerald-300/90 shadow-sm shadow-emerald-500/30',
  red: 'bg-red-600 text-white ring-2 ring-red-300/90 shadow-sm shadow-red-500/30',
};

function StatusIcon({
  icon,
  className,
}: {
  icon: DeliveryStatusDescriptor['icon'];
  className: string;
}) {
  switch (icon) {
    case 'check':
      return <Check className={className} />;
    case 'check-double':
      return <CheckCheck className={className} />;
    case 'eye':
      return <Eye className={className} />;
    case 'reply':
      return <Reply className={className} />;
    case 'send':
      return <Send className={className} />;
    case 'mail':
      return <Mail className={className} />;
    case 'solved':
      return <CheckCircle2 className={className} />;
    case 'trash':
      return <Trash2 className={className} />;
  }
}

interface MessageDeliveryBadgeProps {
  ticket: Ticket;
  role: Role;
  variant?: 'compact' | 'detailed';
}

export function MessageDeliveryBadge({
  ticket,
  role,
  variant = 'compact',
}: MessageDeliveryBadgeProps) {
  const status = getMessageDeliveryStatus(ticket, role);

  if (variant === 'detailed') {
    if (status.isUnreadAlert) {
      return (
        <span
          title={status.tooltip}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[0.7rem] font-extrabold tracking-wide whitespace-nowrap ${UNREAD_ALERT_BADGE_CLASS[status.tone]}`}
        >
          <span className="inline-flex rounded-full h-2 w-2 bg-white shrink-0" />
          <StatusIcon icon={status.icon} className="w-3.5 h-3.5 shrink-0" />
          <span>{status.label}</span>
        </span>
      );
    }

    return (
      <span
        title={status.tooltip}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-bold whitespace-nowrap ${TEXT_TONE_CLASS[status.tone]}`}
      >
        <StatusIcon icon={status.icon} className="w-3.5 h-3.5 shrink-0" />
        <span>{status.label}</span>
      </span>
    );
  }

  if (status.isUnreadAlert) {
    return (
      <span
        title={status.tooltip}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[0.65rem] font-extrabold tracking-wide leading-tight whitespace-nowrap ${UNREAD_ALERT_BADGE_CLASS[status.tone]}`}
      >
        <span className="inline-flex rounded-full h-2 w-2 bg-white shrink-0" />
        <span>{status.compactLabel}</span>
      </span>
    );
  }

  return (
    <span
      title={status.tooltip}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[0.64rem] font-bold leading-none whitespace-nowrap ${TEXT_TONE_CLASS[status.tone]}`}
    >
      <StatusIcon icon={status.icon} className="w-2.5 h-2.5 shrink-0" />
      <span>{status.compactLabel}</span>
    </span>
  );
}
