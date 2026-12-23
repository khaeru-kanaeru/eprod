export type Role = 'produksi' | 'engineering' | 'pic_eng' | 'manager';

export type ThreadParticipantRole = 'produksi' | 'engineering';

export type ActiveView = 'mail' | 'grid' | 'monitoring' | 'dashboard' | 'pic_users';

export type MailFolder = 'inbox' | 'outbox' | 'drafts' | 'trash';

export type TicketStatus = 'pending' | 'need_info' | 'solved';

export type TicketPriority = 'critical' | 'high' | 'normal';

export type DateRangeFilter = 'all' | 'today' | '7d' | '30d';

export type QueueStatusFilter = 'all' | 'pending' | 'need_info';

export type ThreadMessageKind = 'report' | 'reply' | 'need_info' | 'solution';

export const PROD_DEPTS = ['PP', 'HA', 'VCFP', 'Proto', 'HE-DOM'] as const;

export type ProdDept = (typeof PROD_DEPTS)[number];

export const ENG_SECTION_IDS = [
  'Part List',
  'WOS',
  'JointDrawing',
  'HousingDrawing',
  'JigDrawing',
  'DrawingVisual',
  'JobStationACC',
  'JobStationFin',
  'JigBoard',
] as const;

export type EngSectionId = (typeof ENG_SECTION_IDS)[number];

export type SectionTaskStatus = 'open' | 'pending' | 'close';

export type AdminMonitoringStatus = 'open' | 'on_progress' | 'close' | 'pending';

export interface SectionTaskState {
  status: SectionTaskStatus;
  picName: string;
  picUserId?: string;
  assignedPicName?: string;
  assignedPicUserId?: string;
  note: string;
  pendingReason: string;
  hasEvidence: boolean;
  evidencePhotoId: string;
  updatedAtMs: number;
  closedAtMs: number | null;
}

export type SectionPicAssignmentMap = Partial<
  Record<EngSectionId, { picUserId: string; picName: string } | null>
>;

export interface PicEngUser {
  id: string;
  workspaceId: string;
  name: string;
  nameKey: string;
  userCode: string;
  defaultSection: EngSectionId | '';
  defaultSections?: EngSectionId[];
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Workspace {
  id: string;
  name: string;
  prodCode: string;
  prodCodePP?: string;
  prodCodeHA?: string;
  prodCodeVCFP?: string;
  prodCodeProto?: string;
  prodCodeHEDOM?: string;
  engCode: string;
  picEngCode: string;
  managerCode?: string;
  createdAtMs: number;
}

export interface CredentialSession {
  code: string;
  loginCode?: string;
  role: Role;
  workspaceId: string;
  displayName: string;
  savedPic: string;
  sessionId: string;
  prodDept?: ProdDept;
  picUserId?: string;
  picUserCode?: string;
}

export interface WorkspaceMember {
  uid: string;
  workspaceId: string;
  displayName: string;
  activeRole: Role;
}

export interface ThreadMessage {
  id: string;
  workspaceId: string;
  ticketId: string;
  senderRole: ThreadParticipantRole;
  senderName: string;
  body: string;
  kind: ThreadMessageKind;
  hasPhoto: boolean;
  photoId: string;
  sentAtMs: number;
  isRevision?: boolean;
}

export interface ThreadRound {
  roundNumber: number;
  prodMessages: ThreadMessage[];
  engMessages: ThreadMessage[];
  solutionMessage: ThreadMessage | null;
  isSolved: boolean;
}

export interface DraftItem {
  id: string;
  workspaceId: string;
  prodDept?: ProdDept;
  assyNo: string;
  cctNo: string;
  wpNo: string;
  priority: TicketPriority;
  prodPic: string;
  rawText: string;
  tags: string[];
  prodPhotoDataUrl: string | null;
  updatedAtMs: number;
}

export interface Ticket {
  id: string;
  workspaceId: string;
  prodDept: ProdDept;
  assyNo: string;
  cctNo: string;
  wpNo: string;
  priority: TicketPriority;
  prodPic: string;
  rawText: string;
  hasProdPhoto: boolean;
  prodPhotoId: string;
  status: TicketStatus;
  tags: string[];
  revisionNote: string;
  revisionReply: string;
  revisionRequestedBy: string;
  revisionRequestedAtMs: number | null;
  engPic: string;
  engSolution: string;
  hasEngPhoto: boolean;
  engPhotoId: string;
  reportedAtMs: number;
  engViewedAtMs: number | null;
  validatedAtMs: number | null;
  prodReceivedAtMs: number | null;
  lastSenderRole: ThreadParticipantRole;
  lastSenderName: string;
  lastMessagePreview: string;
  lastMessageAtMs: number;
  messageCount: number;
  solveCount: number;
  attachmentCount: number;
  unreadForProd: boolean;
  unreadForEng: boolean;
  isDeleted: boolean;
  deletedAtMs: number | null;
  createdByUid: string;
  affectedSections: EngSectionId[];
  sectionStates: Partial<Record<EngSectionId, SectionTaskState>>;
  affectedSectionsUpdatedAtMs: number | null;
  affectedSectionsBy: string;
  adminSectionMonitoringPending: boolean;
  adminSectionPendingNote: string;
}

export type ToastType = 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  actionLabel?: string;
  onAction?: () => void;
}

export interface LightboxState {
  src: string;
  caption: string;
}

export interface BackupTicketRecord {
  id?: string;
  prodDept?: ProdDept;
  assyNo: string;
  cctNo: string;
  wpNo?: string;
  priority?: TicketPriority;
  prodPic: string;
  rawText: string;
  prodPhoto?: string | null;
  createdAt?: string;
  reportedAtMs?: number;
  status: TicketStatus;
  tags?: string[];
  revisionNote?: string;
  revisionReply?: string;
  revisionRequestedBy?: string;
  engPic?: string;
  engSolution?: string;
  engPhoto?: string | null;
  validatedAt?: string | null;
  validatedAtMs?: number | null;
  affectedSections?: EngSectionId[];
  sectionStates?: Partial<Record<EngSectionId, SectionTaskState>>;
  adminSectionMonitoringPending?: boolean;
  adminSectionPendingNote?: string;
}

export interface BackupPayload {
  app: string;
  exportedAt: string;
  workspaceName?: string;
  tickets: BackupTicketRecord[];
}

export interface SlaPriorityTarget {
  responseMinutes: number;
  resolveMinutes: number;
}

export interface SlaConfig {
  critical: SlaPriorityTarget;
  high: SlaPriorityTarget;
  normal: SlaPriorityTarget;
  warningThresholdPct: number;
}

export type SlaState = 'on_track' | 'warning' | 'overdue' | 'met';

export interface SlaEvaluation {
  state: SlaState;
  isActiveOverdue: boolean;
  isResponseOverdue: boolean;
  responseMinutes: number | null;
  resolveMinutes: number | null;
  elapsedMinutes: number;
  targetResponseMinutes: number;
  targetResolveMinutes: number;
  breachMinutes: number;
  remainingMinutes: number;
  progressPct: number;
  shortLabel: string;
  urgencyRank: number;
}

export type TicketSortMode = 'default' | 'sla_overdue' | 'priority' | 'newest';

export type TicketAuditAction =
  | 'ticket_created'
  | 'need_info_requested'
  | 'customer_replied'
  | 'ticket_reopened'
  | 'sections_updated'
  | 'admin_pending_toggled'
  | 'pic_section_updated'
  | 'ticket_validated'
  | 'ticket_auto_validated'
  | 'ticket_trashed'
  | 'ticket_restored';

export type AuditActorRole = 'produksi' | 'engineering' | 'pic_eng' | 'system';

export interface TicketAuditLog {
  id: string;
  workspaceId: string;
  ticketId: string;
  action: TicketAuditAction;
  actorRole: AuditActorRole;
  actorName: string;
  summary: string;
  detail: string;
  occurredAtMs: number;
  isSynthesized?: boolean;
}

