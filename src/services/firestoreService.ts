import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  DocumentReference,
  enableNetwork,
  FieldPath,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  Query,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AuditActorRole,
  BackupTicketRecord,
  CredentialSession,
  EngSectionId,
  PicEngUser,
  ProdDept,
  Role,
  SectionPicAssignmentMap,
  SectionTaskState,
  SectionTaskStatus,
  ThreadMessage,
  ThreadMessageKind,
  ThreadParticipantRole,
  Ticket,
  TicketAuditAction,
  TicketAuditLog,
  TicketPriority,
  TicketStatus,
  Workspace,
  WorkspaceMember,
} from '../types/ngflow';
import {
  areAllAffectedSectionsClosed,
  buildAutoValidationFromSectionRemarks,
  createEmptySectionState,
  DEFAULT_ENG_CODE,
  DEFAULT_MANAGER_CODE,
  DEFAULT_PIC_ENG_CODE,
  DEFAULT_PROD_CODE,
  DEFAULT_PROD_HA_CODE,
  DEFAULT_PROD_HEDOM_CODE,
  DEFAULT_PROD_PP_CODE,
  DEFAULT_PROD_PROTO_CODE,
  DEFAULT_PROD_VCFP_CODE,
  DEFAULT_WORKSPACE_ID,
  extractTagsFromText,
  FALLBACK_TAG,
  formatCanonicalMpName,
  generateEntityId,
  generateFourDigitUserCode,
  generateSixDigitPin,
  generateWorkspaceId,
  getEngSectionLabel,
  getSectionTaskStatusLabel,
  groupMessagesIntoRounds,
  isValidEngSectionId,
  isValidProdDept,
  normalizePicUserSections,
  matchesSmartQuery,
  normalizeMpNameKey,
  parseRevisionBody,
  REVISION_BODY_PREFIX,
  sanitizeId,
} from '../utils/ngflow';

function sanitizeSectionTaskState(
  raw: SectionTaskState | undefined,
  fallbackMs: number
): SectionTaskState {
  if (!raw) return createEmptySectionState(fallbackMs);
  const status: SectionTaskStatus =
    raw.status === 'close' || raw.status === 'pending' ? raw.status : 'open';
  const evidencePhotoId = String(raw.evidencePhotoId || '').slice(0, 128);
  const cleanPicUserId =
    typeof raw.picUserId === 'string' && raw.picUserId.trim()
      ? raw.picUserId.trim().slice(0, 128)
      : '';
  const cleanAssignedPicName =
    typeof raw.assignedPicName === 'string' && raw.assignedPicName.trim()
      ? raw.assignedPicName.trim().slice(0, 80)
      : '';
  const cleanAssignedPicUserId =
    typeof raw.assignedPicUserId === 'string' && raw.assignedPicUserId.trim()
      ? raw.assignedPicUserId.trim().slice(0, 128)
      : '';
  return {
    status,
    picName: String(raw.picName || '').slice(0, 80),
    ...(cleanPicUserId ? { picUserId: cleanPicUserId } : {}),
    ...(cleanAssignedPicName ? { assignedPicName: cleanAssignedPicName } : {}),
    ...(cleanAssignedPicUserId ? { assignedPicUserId: cleanAssignedPicUserId } : {}),
    note: String(raw.note || '').slice(0, 1500),
    pendingReason: status === 'pending' ? String(raw.pendingReason || '').slice(0, 500) : '',
    hasEvidence: Boolean(raw.hasEvidence && evidencePhotoId),
    evidencePhotoId,
    updatedAtMs:
      typeof raw.updatedAtMs === 'number' && raw.updatedAtMs > 0 ? raw.updatedAtMs : fallbackMs,
    closedAtMs:
      status === 'close'
        ? typeof raw.closedAtMs === 'number' && raw.closedAtMs > 0
          ? raw.closedAtMs
          : fallbackMs
        : null,
  };
}

function sanitizeSectionStatesMap(
  sections: EngSectionId[],
  rawStates: Partial<Record<EngSectionId, SectionTaskState>> | undefined,
  fallbackMs: number
): Partial<Record<EngSectionId, SectionTaskState>> {
  const clean: Partial<Record<EngSectionId, SectionTaskState>> = {};
  for (const sec of sections) {
    clean[sec] = sanitizeSectionTaskState(rawStates?.[sec], fallbackMs);
  }
  return clean;
}

function timestampToMs(val: unknown): number | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    const fn = (val as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') return fn();
  }
  return null;
}

function makePreview(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 260);
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  if (code === 'permission-denied' || code.includes('permission-denied')) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  );
}

async function getWorkspaceActorCodes(
  workspaceId: string,
  fallbackCode: string
): Promise<{ prodCode: string; engCode: string }> {
  let prodCode = fallbackCode;
  let engCode = fallbackCode;
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (wsSnap.exists()) {
      const wsData = wsSnap.data();
      if (typeof wsData.prodCode === 'string' && wsData.prodCode) prodCode = wsData.prodCode;
      if (typeof wsData.engCode === 'string' && wsData.engCode) engCode = wsData.engCode;
    }
  } catch {
    // fallback to provided code
  }
  return { prodCode, engCode };
}

async function recreateTicketAsPendingKeepingSubcollections(
  workspaceId: string,
  sessionId: string,
  fallbackActorCode: string,
  fallbackTicket: Ticket,
  overrides?: {
    affectedSections?: EngSectionId[];
    sectionStates?: Partial<Record<EngSectionId, SectionTaskState>>;
    affectedSectionsBy?: string;
    unreadForEng?: boolean;
    tags?: string[];
    priority?: TicketPriority;
    rawText?: string;
    hasProdPhoto?: boolean;
    prodPhotoId?: string;
    attachmentCount?: number;
    messageCount?: number;
  }
): Promise<{ currentTicket: Ticket; prodCode: string; engCode: string }> {
  const ticketRef = doc(db, 'workspaces', workspaceId, 'tickets', fallbackTicket.id);
  const { prodCode, engCode } = await getWorkspaceActorCodes(workspaceId, fallbackActorCode);

  let currentTicket = fallbackTicket;
  let existingCreatedByUid = fallbackTicket.createdByUid || sessionId || 'system';
  try {
    const snap = await getDoc(ticketRef);
    if (snap.exists()) {
      const data = snap.data();
      currentTicket = mapTicketDoc(data);
      if (typeof data.createdByUid === 'string' && data.createdByUid.trim()) {
        existingCreatedByUid = data.createdByUid.trim().slice(0, 128);
      }
    }
  } catch {
    // proceed with fallback ticket snapshot
  }

  if (currentTicket.status === 'solved' && !currentTicket.isDeleted) {
    await updateDoc(ticketRef, {
      isDeleted: true,
      deletedAtMs: Date.now(),
      actorCode: fallbackActorCode,
      updatedAt: serverTimestamp(),
    });
  }

  await deleteDoc(ticketRef);

  const nextSections = (
    overrides?.affectedSections ?? currentTicket.affectedSections ?? []
  ).slice(0, 10);
  const nextStates = sanitizeSectionStatesMap(
    nextSections,
    overrides?.sectionStates ?? currentTicket.sectionStates,
    currentTicket.affectedSectionsUpdatedAtMs || currentTicket.reportedAtMs || Date.now()
  );
  const baseTags =
    overrides?.tags && overrides.tags.length > 0 ? overrides.tags : currentTicket.tags;
  const cleanTags =
    baseTags.length > 0
      ? baseTags.slice(0, 10).map((t) => t.trim().slice(0, 60)).filter(Boolean)
      : [FALLBACK_TAG];
  const nextRawText = (overrides?.rawText ?? currentTicket.rawText).trim().slice(0, 2000) || '-';
  const nextProdPic = currentTicket.prodPic.trim().slice(0, 80) || 'Customer';
  const nextReportedAtMs = currentTicket.reportedAtMs || Date.now();

  await setDoc(ticketRef, {
    id: currentTicket.id,
    workspaceId,
    prodDept: isValidProdDept(currentTicket.prodDept) ? currentTicket.prodDept : 'HA',
    assyNo: currentTicket.assyNo.slice(0, 60) || '-',
    cctNo: currentTicket.cctNo.slice(0, 60) || '-',
    wpNo: currentTicket.wpNo.slice(0, 40),
    priority: overrides?.priority ?? currentTicket.priority,
    prodPic: nextProdPic,
    rawText: nextRawText,
    hasProdPhoto: overrides?.hasProdPhoto ?? currentTicket.hasProdPhoto,
    prodPhotoId: (overrides?.prodPhotoId ?? currentTicket.prodPhotoId).slice(0, 128),
    status: 'pending',
    tags: cleanTags.length > 0 ? cleanTags : [FALLBACK_TAG],
    revisionNote: '',
    revisionReply: currentTicket.revisionReply.slice(0, 1500),
    revisionRequestedBy: '',
    revisionRequestedAt: null,
    engPic: '',
    engSolution: '',
    hasEngPhoto: false,
    engPhotoId: '',
    reportedAtMs: nextReportedAtMs,
    engViewedAtMs: currentTicket.engViewedAtMs || null,
    validatedAtMs: null,
    validatedAt: null,
    prodReceivedAtMs: null,
    lastSenderRole: 'produksi',
    lastSenderName: nextProdPic,
    lastMessagePreview: makePreview(currentTicket.revisionReply || nextRawText),
    lastMessageAtMs: currentTicket.lastMessageAtMs || nextReportedAtMs,
    messageCount: Math.max(1, Math.min(500, overrides?.messageCount ?? currentTicket.messageCount ?? 1)),
    solveCount: 0,
    attachmentCount: Math.max(
      0,
      Math.min(200, overrides?.attachmentCount ?? currentTicket.attachmentCount ?? 0)
    ),
    unreadForProd: false,
    unreadForEng: overrides?.unreadForEng ?? true,
    isDeleted: false,
    deletedAtMs: null,
    affectedSections: nextSections,
    sectionStates: nextStates,
    affectedSectionsUpdatedAtMs:
      overrides?.affectedSections !== undefined
        ? Date.now()
        : currentTicket.affectedSectionsUpdatedAtMs || null,
    affectedSectionsBy: (
      overrides?.affectedSectionsBy ?? currentTicket.affectedSectionsBy ?? ''
    ).slice(0, 80),
    adminSectionMonitoringPending: Boolean(currentTicket.adminSectionMonitoringPending),
    adminSectionPendingNote: (currentTicket.adminSectionPendingNote || '').slice(0, 500),
    actorCode: prodCode,
    createdByUid: existingCreatedByUid.slice(0, 128) || 'system',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { currentTicket, prodCode, engCode };
}

function mapTicketDoc(data: DocumentData): Ticket {
  const priority: TicketPriority =
    data.priority === 'critical' || data.priority === 'high' ? data.priority : 'normal';
  const status: TicketStatus =
    data.status === 'solved' || data.status === 'need_info' ? data.status : 'pending';

  const reportedAtMs =
    typeof data.reportedAtMs === 'number' && data.reportedAtMs > 0
      ? data.reportedAtMs
      : timestampToMs(data.createdAt) || Date.now();
  const validatedAtMs =
    typeof data.validatedAtMs === 'number' && data.validatedAtMs > 0
      ? data.validatedAtMs
      : timestampToMs(data.validatedAt);
  const revisionRequestedAtMs = timestampToMs(data.revisionRequestedAt);

  const rawText = String(data.rawText || '');
  const revisionNote = String(data.revisionNote || '');
  const revisionReply = String(data.revisionReply || '');
  const engSolution = String(data.engSolution || '');
  const prodPic = String(data.prodPic || '');
  const engPic = String(data.engPic || '');
  const revisionRequestedBy = String(data.revisionRequestedBy || '');

  const inferredSenderRole: ThreadParticipantRole =
    data.lastSenderRole === 'engineering' || data.lastSenderRole === 'produksi'
      ? data.lastSenderRole
      : status === 'solved' || status === 'need_info'
        ? 'engineering'
        : 'produksi';

  const inferredSenderName =
    typeof data.lastSenderName === 'string' && data.lastSenderName.trim()
      ? data.lastSenderName
      : inferredSenderRole === 'engineering'
        ? engPic || revisionRequestedBy || 'Engineering'
        : prodPic || 'Customer';

  const inferredPreview =
    typeof data.lastMessagePreview === 'string' && data.lastMessagePreview.trim()
      ? data.lastMessagePreview
      : makePreview(
          status === 'solved' && engSolution
            ? engSolution
            : status === 'need_info' && revisionNote
              ? revisionNote
              : revisionReply || rawText
        );

  const inferredLastAtMs =
    typeof data.lastMessageAtMs === 'number' && data.lastMessageAtMs > 0
      ? data.lastMessageAtMs
      : Math.max(reportedAtMs, revisionRequestedAtMs || 0, validatedAtMs || 0);

  const inferredMessageCount =
    typeof data.messageCount === 'number' && data.messageCount >= 1
      ? data.messageCount
      : 1 + (revisionNote ? 1 : 0) + (revisionReply ? 1 : 0) + (engSolution ? 1 : 0);

  const engViewedAtMs =
    typeof data.engViewedAtMs === 'number' && data.engViewedAtMs > 0
      ? data.engViewedAtMs
      : status === 'need_info' || status === 'solved'
        ? revisionRequestedAtMs || validatedAtMs || reportedAtMs
        : null;

  const prodReceivedAtMs =
    typeof data.prodReceivedAtMs === 'number' && data.prodReceivedAtMs > 0
      ? data.prodReceivedAtMs
      : null;

  const affectedSections: EngSectionId[] = Array.isArray(data.affectedSections)
    ? Array.from(new Set(data.affectedSections.filter(isValidEngSectionId))).slice(0, 10)
    : [];

  const affectedSectionsUpdatedAtMs =
    typeof data.affectedSectionsUpdatedAtMs === 'number' && data.affectedSectionsUpdatedAtMs > 0
      ? data.affectedSectionsUpdatedAtMs
      : null;

  const sectionStates: Partial<Record<EngSectionId, SectionTaskState>> = {};
  const rawStates =
    data.sectionStates && typeof data.sectionStates === 'object' ? data.sectionStates : {};
  for (const sec of affectedSections) {
    const raw = (rawStates as Record<string, Record<string, unknown> | undefined>)[sec];
    if (raw && typeof raw === 'object') {
      const secStatus: SectionTaskStatus =
        raw.status === 'close' || raw.status === 'pending' ? raw.status : 'open';
      const evidencePhotoId = String(raw.evidencePhotoId || '');
      const rawPicUserId =
        typeof raw.picUserId === 'string' && raw.picUserId.trim() ? raw.picUserId.trim() : '';
      const rawAssignedPicName =
        typeof raw.assignedPicName === 'string' && raw.assignedPicName.trim()
          ? raw.assignedPicName.trim()
          : '';
      const rawAssignedPicUserId =
        typeof raw.assignedPicUserId === 'string' && raw.assignedPicUserId.trim()
          ? raw.assignedPicUserId.trim()
          : '';
      sectionStates[sec] = {
        status: secStatus,
        picName: String(raw.picName || ''),
        ...(rawPicUserId ? { picUserId: rawPicUserId } : {}),
        ...(rawAssignedPicName ? { assignedPicName: rawAssignedPicName } : {}),
        ...(rawAssignedPicUserId ? { assignedPicUserId: rawAssignedPicUserId } : {}),
        note: String(raw.note || ''),
        pendingReason: String(raw.pendingReason || ''),
        hasEvidence: Boolean(raw.hasEvidence && evidencePhotoId),
        evidencePhotoId,
        updatedAtMs:
          typeof raw.updatedAtMs === 'number' && raw.updatedAtMs > 0
            ? raw.updatedAtMs
            : affectedSectionsUpdatedAtMs || reportedAtMs,
        closedAtMs:
          typeof raw.closedAtMs === 'number' && raw.closedAtMs > 0 ? raw.closedAtMs : null,
      };
    } else {
      sectionStates[sec] = createEmptySectionState(affectedSectionsUpdatedAtMs || reportedAtMs);
    }
  }

  return {
    id: String(data.id || ''),
    workspaceId: String(data.workspaceId || ''),
    prodDept: isValidProdDept(data.prodDept) ? data.prodDept : 'HA',
    assyNo: String(data.assyNo || ''),
    cctNo: String(data.cctNo || ''),
    wpNo: String(data.wpNo || ''),
    priority,
    prodPic,
    rawText,
    hasProdPhoto: Boolean(data.hasProdPhoto),
    prodPhotoId: String(data.prodPhotoId || ''),
    status,
    tags: Array.isArray(data.tags) && data.tags.length > 0 ? data.tags.map(String) : [FALLBACK_TAG],
    revisionNote,
    revisionReply,
    revisionRequestedBy,
    revisionRequestedAtMs,
    engPic,
    engSolution,
    hasEngPhoto: Boolean(data.hasEngPhoto),
    engPhotoId: String(data.engPhotoId || ''),
    reportedAtMs,
    engViewedAtMs,
    validatedAtMs,
    prodReceivedAtMs,
    lastSenderRole: inferredSenderRole,
    lastSenderName: inferredSenderName,
    lastMessagePreview: inferredPreview,
    lastMessageAtMs: inferredLastAtMs,
    messageCount: inferredMessageCount,
    solveCount:
      typeof data.solveCount === 'number' && data.solveCount >= 0
        ? data.solveCount
        : status === 'solved'
          ? 1
          : 0,
    attachmentCount:
      typeof data.attachmentCount === 'number' && data.attachmentCount >= 0
        ? data.attachmentCount
        : (Boolean(data.hasProdPhoto) ? 1 : 0) + (Boolean(data.hasEngPhoto) ? 1 : 0),
    unreadForProd:
      typeof data.unreadForProd === 'boolean'
        ? data.unreadForProd
        : status === 'need_info',
    unreadForEng:
      typeof data.unreadForEng === 'boolean'
        ? data.unreadForEng
        : status === 'pending',
    isDeleted: Boolean(data.isDeleted),
    deletedAtMs:
      typeof data.deletedAtMs === 'number' && data.deletedAtMs > 0 ? data.deletedAtMs : null,
    createdByUid: String(data.createdByUid || ''),
    affectedSections,
    sectionStates,
    affectedSectionsUpdatedAtMs,
    affectedSectionsBy: String(data.affectedSectionsBy || ''),
    adminSectionMonitoringPending: Boolean(data.adminSectionMonitoringPending),
    adminSectionPendingNote: String(data.adminSectionPendingNote || ''),
  };
}

function mapThreadMessageDoc(data: DocumentData): ThreadMessage {
  const kind: ThreadMessageKind =
    data.kind === 'report' ||
    data.kind === 'reply' ||
    data.kind === 'need_info' ||
    data.kind === 'solution'
      ? data.kind
      : 'reply';

  const parsed = parseRevisionBody(String(data.body || ''));

  return {
    id: String(data.id || ''),
    workspaceId: String(data.workspaceId || ''),
    ticketId: String(data.ticketId || ''),
    senderRole: data.senderRole === 'engineering' ? 'engineering' : 'produksi',
    senderName: String(data.senderName || ''),
    body: parsed.body,
    kind,
    hasPhoto: Boolean(data.hasPhoto),
    photoId: String(data.photoId || ''),
    sentAtMs:
      typeof data.sentAtMs === 'number' && data.sentAtMs > 0
        ? data.sentAtMs
        : timestampToMs(data.createdAt) || Date.now(),
    isRevision: parsed.isRevision,
  };
}

function mapWorkspaceDoc(data: DocumentData): Workspace {
  return {
    id: String(data.id || ''),
    name: String(data.name || 'Tim Pabrik ENDOC'),
    prodCode: String(data.prodCode || ''),
    prodCodePP: String(data.prodCodePP || ''),
    prodCodeHA: String(data.prodCodeHA || ''),
    prodCodeVCFP: String(data.prodCodeVCFP || ''),
    prodCodeProto: String(data.prodCodeProto || ''),
    prodCodeHEDOM: String(data.prodCodeHEDOM || ''),
    engCode: String(data.engCode || ''),
    picEngCode: String(data.picEngCode || ''),
    managerCode: String(data.managerCode || ''),
    createdAtMs: timestampToMs(data.createdAt) || Date.now(),
  };
}

function normalizeDisplayName(raw: string, role: Role, prodDept?: ProdDept): string {
  const cleaned = raw.trim().slice(0, 80);
  if (cleaned) return cleaned;
  if (role === 'engineering') return 'Admin ENG';
  if (role === 'pic_eng') return 'PIC Engineering';
  if (role === 'manager') return 'Manager';
  return prodDept ? `Customer ${prodDept}` : 'Customer';
}

export async function ensureDefaultWorkspaceExists(): Promise<void> {
  const wsRef = doc(db, 'workspaces', DEFAULT_WORKSPACE_ID);
  const wsSnap = await getDoc(wsRef);
  const defaultName = 'Line 01 — Customer & Engineering';

  if (!wsSnap.exists()) {
    const batch = writeBatch(db);
    batch.set(wsRef, {
      id: DEFAULT_WORKSPACE_ID,
      name: defaultName,
      prodCode: DEFAULT_PROD_CODE,
      prodCodePP: DEFAULT_PROD_PP_CODE,
      prodCodeHA: DEFAULT_PROD_HA_CODE,
      prodCodeVCFP: DEFAULT_PROD_VCFP_CODE,
      prodCodeProto: DEFAULT_PROD_PROTO_CODE,
      prodCodeHEDOM: DEFAULT_PROD_HEDOM_CODE,
      engCode: DEFAULT_ENG_CODE,
      picEngCode: DEFAULT_PIC_ENG_CODE,
      managerCode: DEFAULT_MANAGER_CODE,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PROD_CODE), {
      code: DEFAULT_PROD_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'produksi',
      prodDept: 'HA',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PROD_PP_CODE), {
      code: DEFAULT_PROD_PP_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'produksi',
      prodDept: 'PP',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PROD_HA_CODE), {
      code: DEFAULT_PROD_HA_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'produksi',
      prodDept: 'HA',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PROD_VCFP_CODE), {
      code: DEFAULT_PROD_VCFP_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'produksi',
      prodDept: 'VCFP',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PROD_PROTO_CODE), {
      code: DEFAULT_PROD_PROTO_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'produksi',
      prodDept: 'Proto',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PROD_HEDOM_CODE), {
      code: DEFAULT_PROD_HEDOM_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'produksi',
      prodDept: 'HE-DOM',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_ENG_CODE), {
      code: DEFAULT_ENG_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'engineering',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_PIC_ENG_CODE), {
      code: DEFAULT_PIC_ENG_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'pic_eng',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', DEFAULT_MANAGER_CODE), {
      code: DEFAULT_MANAGER_CODE,
      workspaceId: DEFAULT_WORKSPACE_ID,
      role: 'manager',
      workspaceName: defaultName,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return;
  }

  // Legacy upgrade: backfill missing picEngCode, managerCode & per-department Customer codes (PP, HA, VCFP, Proto, HE-DOM)
  const existingData = wsSnap.data();
  const wsName = String(existingData.name || defaultName);
  const wsPatch: Record<string, string> = {};
  if (!String(existingData.picEngCode || '')) wsPatch.picEngCode = DEFAULT_PIC_ENG_CODE;
  if (!String(existingData.managerCode || '')) wsPatch.managerCode = DEFAULT_MANAGER_CODE;
  if (!String(existingData.prodCodePP || '')) wsPatch.prodCodePP = DEFAULT_PROD_PP_CODE;
  if (!String(existingData.prodCodeHA || '')) wsPatch.prodCodeHA = DEFAULT_PROD_HA_CODE;
  if (!String(existingData.prodCodeVCFP || '')) wsPatch.prodCodeVCFP = DEFAULT_PROD_VCFP_CODE;
  if (!String(existingData.prodCodeProto || '')) wsPatch.prodCodeProto = DEFAULT_PROD_PROTO_CODE;
  if (!String(existingData.prodCodeHEDOM || '')) wsPatch.prodCodeHEDOM = DEFAULT_PROD_HEDOM_CODE;

  const neededCreds: Array<{ code: string; role: Role; prodDept?: ProdDept }> = [
    { code: DEFAULT_PIC_ENG_CODE, role: 'pic_eng' },
    { code: DEFAULT_MANAGER_CODE, role: 'manager' },
    { code: DEFAULT_PROD_PP_CODE, role: 'produksi', prodDept: 'PP' },
    { code: DEFAULT_PROD_HA_CODE, role: 'produksi', prodDept: 'HA' },
    { code: DEFAULT_PROD_VCFP_CODE, role: 'produksi', prodDept: 'VCFP' },
    { code: DEFAULT_PROD_PROTO_CODE, role: 'produksi', prodDept: 'Proto' },
    { code: DEFAULT_PROD_HEDOM_CODE, role: 'produksi', prodDept: 'HE-DOM' },
  ];

  const credSnaps = await Promise.all(
    neededCreds.map((item) => getDoc(doc(db, 'credentials', item.code)))
  );
  const hasMissingCred = credSnaps.some((snap) => !snap.exists());

  if (Object.keys(wsPatch).length > 0 || hasMissingCred) {
    const batch = writeBatch(db);
    if (Object.keys(wsPatch).length > 0) {
      batch.update(wsRef, wsPatch);
    }
    neededCreds.forEach((item, idx) => {
      if (!credSnaps[idx].exists()) {
        batch.set(doc(db, 'credentials', item.code), {
          code: item.code,
          workspaceId: DEFAULT_WORKSPACE_ID,
          role: item.role,
          ...(item.prodDept ? { prodDept: item.prodDept } : {}),
          workspaceName: wsName,
          createdAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  }
}

async function upsertWorkspaceMember(
  workspaceId: string,
  sessionId: string,
  displayName: string,
  activeRole: Role,
  actorCode: string
): Promise<void> {
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', sessionId);
  const memberSnap = await getDoc(memberRef);

  if (memberSnap.exists()) {
    await updateDoc(memberRef, {
      displayName,
      activeRole,
      actorCode,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(memberRef, {
      uid: sessionId,
      workspaceId,
      displayName,
      activeRole,
      actorCode,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

function isOfflineOrUnavailableError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    code.includes('unavailable') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('network')
  );
}

async function getDocWithOfflineRetry(ref: DocumentReference) {
  try {
    return await getDoc(ref);
  } catch (error) {
    if (!isOfflineOrUnavailableError(error)) {
      throw error;
    }
    await enableNetwork(db).catch(() => undefined);
    await new Promise((resolve) => window.setTimeout(resolve, 1200));
    return await getDoc(ref);
  }
}

export async function authenticateWithCredentialCode(
  rawCode: string,
  displayNameInput: string,
  sessionId: string
): Promise<{ workspace: Workspace; session: CredentialSession } | null> {
  const code = rawCode.replace(/\D/g, '').slice(0, 6);
  if (!/^[0-9]{6}$/.test(code)) {
    return null;
  }

  const credPath = `credentials/${code}`;
  try {
    const credRef = doc(db, 'credentials', code);
    let credSnap = await getDocWithOfflineRetry(credRef);

    if (
      !credSnap.exists() &&
      (code === DEFAULT_PROD_CODE ||
        code === DEFAULT_PROD_PP_CODE ||
        code === DEFAULT_PROD_HA_CODE ||
        code === DEFAULT_PROD_VCFP_CODE ||
        code === DEFAULT_PROD_PROTO_CODE ||
        code === DEFAULT_PROD_HEDOM_CODE ||
        code === DEFAULT_ENG_CODE ||
        code === DEFAULT_PIC_ENG_CODE ||
        code === DEFAULT_MANAGER_CODE)
    ) {
      await ensureDefaultWorkspaceExists();
      credSnap = await getDocWithOfflineRetry(credRef);
    }

    // Support personal PIC ENG login via 00 + 4-digit userCode
    if (!credSnap.exists()) {
      if (code.startsWith('00')) {
        const fourDigit = code.slice(2);
        await ensureDefaultWorkspaceExists();
        const defaultWsSnap = await getDoc(doc(db, 'workspaces', DEFAULT_WORKSPACE_ID));
        if (!defaultWsSnap.exists()) return null;
        const workspace = mapWorkspaceDoc(defaultWsSnap.data());
        const usersSnap = await getDocs(
          query(
            collection(db, 'workspaces', workspace.id, 'picUsers'),
            where('workspaceId', '==', workspace.id),
            limit(200)
          )
        );
        const matchedDoc = usersSnap.docs
          .map((d) => mapPicEngUserDoc(d.data(), d.id, workspace.id))
          .find((u) => u.active && u.userCode === fourDigit);
        if (!matchedDoc || !workspace.picEngCode) {
          return null;
        }
        const displayName = matchedDoc.name;
        await upsertWorkspaceMember(workspace.id, sessionId, displayName, 'pic_eng', workspace.picEngCode);
        return {
          workspace,
          session: {
            code: workspace.picEngCode,
            loginCode: code,
            role: 'pic_eng',
            workspaceId: workspace.id,
            displayName,
            savedPic: matchedDoc.name,
            sessionId,
            picUserId: matchedDoc.id,
            picUserCode: matchedDoc.userCode,
          },
        };
      }
      return null;
    }

    const credData = credSnap.data();
    const workspaceId = String(credData.workspaceId || '');
    const role: Role =
      credData.role === 'engineering'
        ? 'engineering'
        : credData.role === 'pic_eng'
          ? 'pic_eng'
          : credData.role === 'manager'
            ? 'manager'
            : 'produksi';

    const wsSnap = await getDocWithOfflineRetry(doc(db, 'workspaces', workspaceId));
    if (!wsSnap.exists()) {
      return null;
    }

    let workspace = mapWorkspaceDoc(wsSnap.data());
    if (
      workspace.id === DEFAULT_WORKSPACE_ID &&
      (!workspace.picEngCode ||
        !workspace.managerCode ||
        !workspace.prodCodePP ||
        !workspace.prodCodeHA ||
        !workspace.prodCodeVCFP ||
        !workspace.prodCodeProto ||
        !workspace.prodCodeHEDOM)
    ) {
      await ensureDefaultWorkspaceExists();
      const refreshedWs = await getDoc(doc(db, 'workspaces', workspaceId));
      if (refreshedWs.exists()) {
        workspace = mapWorkspaceDoc(refreshedWs.data());
      }
    }

    // Personal PIC ENG credential (00XXXX): validate referenced PicEngUser is still active and code matches
    const credPicUserId = typeof credData.picUserId === 'string' ? credData.picUserId : '';
    if (role === 'pic_eng' && code.startsWith('00') && credPicUserId) {
      const expectedFourDigit = code.slice(2);
      const picUserSnap = await getDoc(
        doc(db, 'workspaces', workspace.id, 'picUsers', credPicUserId)
      );
      let resolvedPicUser: PicEngUser | null = null;
      if (picUserSnap.exists()) {
        const candidate = mapPicEngUserDoc(picUserSnap.data(), picUserSnap.id, workspace.id);
        if (candidate.active && candidate.userCode === expectedFourDigit) {
          resolvedPicUser = candidate;
        }
      }
      // Fallback scan in same workspace in case code was reassigned to another active user
      if (!resolvedPicUser) {
        const usersSnap = await getDocs(
          query(
            collection(db, 'workspaces', workspace.id, 'picUsers'),
            where('workspaceId', '==', workspace.id),
            limit(200)
          )
        );
        resolvedPicUser =
          usersSnap.docs
            .map((d) => mapPicEngUserDoc(d.data(), d.id, workspace.id))
            .find((u) => u.active && u.userCode === expectedFourDigit) || null;
      }
      if (!resolvedPicUser || !workspace.picEngCode) {
        return null;
      }

      const displayName = resolvedPicUser.name;
      await upsertWorkspaceMember(workspace.id, sessionId, displayName, 'pic_eng', workspace.picEngCode);
      return {
        workspace,
        session: {
          code: workspace.picEngCode,
          loginCode: code,
          role: 'pic_eng',
          workspaceId: workspace.id,
          displayName,
          savedPic: resolvedPicUser.name,
          sessionId,
          picUserId: resolvedPicUser.id,
          picUserCode: resolvedPicUser.userCode,
        },
      };
    }

    // Resolve Customer department (PP, HA, VCFP, Proto, HE-DOM) directly from credential code — no manual picker
    let resolvedProdDept: ProdDept | undefined = undefined;
    if (role === 'produksi') {
      if (isValidProdDept(credData.prodDept)) {
        resolvedProdDept = credData.prodDept;
      } else if (workspace.prodCodePP && code === workspace.prodCodePP) {
        resolvedProdDept = 'PP';
      } else if (workspace.prodCodeHA && code === workspace.prodCodeHA) {
        resolvedProdDept = 'HA';
      } else if (workspace.prodCodeVCFP && code === workspace.prodCodeVCFP) {
        resolvedProdDept = 'VCFP';
      } else if (workspace.prodCodeProto && code === workspace.prodCodeProto) {
        resolvedProdDept = 'Proto';
      } else if (workspace.prodCodeHEDOM && code === workspace.prodCodeHEDOM) {
        resolvedProdDept = 'HE-DOM';
      } else {
        resolvedProdDept = 'HA';
      }
    }

    const displayName = normalizeDisplayName(displayNameInput, role, resolvedProdDept);

    await upsertWorkspaceMember(workspace.id, sessionId, displayName, role, code);

    return {
      workspace,
      session: {
        code,
        loginCode: code,
        role,
        workspaceId: workspace.id,
        displayName,
        savedPic: '',
        sessionId,
        prodDept: resolvedProdDept,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, credPath);
  }
}

async function allocateUniquePin(excludePins: string[] = []): Promise<string> {
  const excluded = new Set(excludePins.filter(Boolean));
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = generateSixDigitPin();
    if (excluded.has(candidate)) continue;
    const existingSnap = await getDoc(doc(db, 'credentials', candidate));
    if (!existingSnap.exists()) {
      return candidate;
    }
  }
  throw new Error('Gagal menghasilkan kode kredensial 6 digit unik. Coba lagi.');
}

export async function createWorkspaceWithCredentials(
  name: string,
  initialRole: Role,
  displayNameInput: string,
  sessionId: string
): Promise<{ workspace: Workspace; session: CredentialSession }> {
  const wsId = generateWorkspaceId();
  const cleanName = name.trim().slice(0, 80) || 'Tim Pabrik NG-Flow';
  const wsPath = `workspaces/${wsId}`;

  try {
    const prodCode = await allocateUniquePin();
    const engCode = await allocateUniquePin([prodCode]);
    const picEngCode = await allocateUniquePin([prodCode, engCode]);
    const managerCode = await allocateUniquePin([prodCode, engCode, picEngCode]);

    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', wsId), {
      id: wsId,
      name: cleanName,
      prodCode,
      engCode,
      picEngCode,
      managerCode,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', prodCode), {
      code: prodCode,
      workspaceId: wsId,
      role: 'produksi',
      workspaceName: cleanName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', engCode), {
      code: engCode,
      workspaceId: wsId,
      role: 'engineering',
      workspaceName: cleanName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', picEngCode), {
      code: picEngCode,
      workspaceId: wsId,
      role: 'pic_eng',
      workspaceName: cleanName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credentials', managerCode), {
      code: managerCode,
      workspaceId: wsId,
      role: 'manager',
      workspaceName: cleanName,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    const activeCode =
      initialRole === 'engineering'
        ? engCode
        : initialRole === 'pic_eng'
          ? picEngCode
          : initialRole === 'manager'
            ? managerCode
            : prodCode;
    const displayName = normalizeDisplayName(displayNameInput, initialRole);
    await upsertWorkspaceMember(wsId, sessionId, displayName, initialRole, activeCode);

    return {
      workspace: {
        id: wsId,
        name: cleanName,
        prodCode,
        engCode,
        picEngCode,
        managerCode,
        createdAtMs: Date.now(),
      },
      session: {
        code: activeCode,
        role: initialRole,
        workspaceId: wsId,
        displayName,
        savedPic: '',
        sessionId,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, wsPath);
  }
}

export function subscribeWorkspaceTickets(
  workspaceId: string,
  onTickets: (tickets: Ticket[]) => void,
  onError: (error: Error) => void
): () => void {
  const path = `workspaces/${workspaceId}/tickets`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'tickets'),
    where('workspaceId', '==', workspaceId),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapTicketDoc(d.data()));
      onTickets(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeTicketMessages(
  workspaceId: string,
  ticketId: string,
  onMessages: (messages: ThreadMessage[]) => void
): () => void {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}/messages`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'tickets', ticketId, 'messages'),
    where('workspaceId', '==', workspaceId),
    where('ticketId', '==', ticketId),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapThreadMessageDoc(d.data()))
        .sort((a, b) => a.sentAtMs - b.sentAtMs);
      onMessages(list);
    },
    (error) => {
      console.error('Messages listener error at', path, error);
    }
  );
}

export async function fetchTicketMessages(
  workspaceId: string,
  ticketId: string
): Promise<ThreadMessage[]> {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}/messages`;
  try {
    const q = query(
      collection(db, 'workspaces', workspaceId, 'tickets', ticketId, 'messages'),
      where('workspaceId', '==', workspaceId),
      where('ticketId', '==', ticketId),
      limit(100)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((d) => mapThreadMessageDoc(d.data()))
      .sort((a, b) => a.sentAtMs - b.sentAtMs);
  } catch (error) {
    console.warn('Could not fetch messages at', path, error);
    return [];
  }
}

function mapAuditLogDoc(data: DocumentData): TicketAuditLog {
  return {
    id: String(data.id || ''),
    workspaceId: String(data.workspaceId || ''),
    ticketId: String(data.ticketId || ''),
    action: (data.action as TicketAuditAction) || 'ticket_created',
    actorRole: (data.actorRole as AuditActorRole) || 'system',
    actorName: String(data.actorName || 'Sistem'),
    summary: String(data.summary || ''),
    detail: String(data.detail || ''),
    occurredAtMs:
      typeof data.occurredAtMs === 'number'
        ? data.occurredAtMs
        : data.createdAt instanceof Timestamp
          ? data.createdAt.toMillis()
          : Date.now(),
  };
}

export function subscribeTicketAuditLogs(
  workspaceId: string,
  ticketId: string,
  onLogs: (logs: TicketAuditLog[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}/auditLogs`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'tickets', ticketId, 'auditLogs'),
    where('workspaceId', '==', workspaceId),
    where('ticketId', '==', ticketId),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapAuditLogDoc(d.data()))
        .sort((a, b) => b.occurredAtMs - a.occurredAtMs);
      onLogs(list);
    },
    (error) => {
      console.warn('Audit logs listener error at', path, error);
      onError?.(error);
    }
  );
}

export async function recordTicketAuditLog(
  workspaceId: string,
  ticketId: string,
  actorCode: string,
  entry: {
    action: TicketAuditAction;
    actorRole: AuditActorRole;
    actorName: string;
    summary: string;
    detail?: string;
    occurredAtMs?: number;
  }
): Promise<void> {
  if (!workspaceId || !ticketId || !/^[0-9]{6}$/.test(actorCode)) return;
  const logId = generateEntityId('AUD');
  const occurredAtMs = entry.occurredAtMs || Date.now();
  const cleanActor = (entry.actorName || 'Sistem').trim().slice(0, 80) || 'Sistem';
  const cleanSummary = (entry.summary || entry.action).trim().slice(0, 200) || 'Aktivitas tiket';
  const cleanDetail = (entry.detail || '').trim().slice(0, 1000);

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticketId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      ticketId,
      action: entry.action,
      actorRole: entry.actorRole,
      actorName: cleanActor,
      summary: cleanSummary,
      detail: cleanDetail,
      occurredAtMs,
      actorCode,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not persist audit log entry:', entry.action, error);
  }
}

export function subscribeWorkspaceMembers(
  workspaceId: string,
  onMembers: (members: WorkspaceMember[]) => void
): () => void {
  const path = `workspaces/${workspaceId}/members`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'members'),
    where('workspaceId', '==', workspaceId),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceMember[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          workspaceId: String(data.workspaceId || workspaceId),
          displayName: String(data.displayName || 'Anggota'),
          activeRole:
            data.activeRole === 'pic_eng'
              ? 'pic_eng'
              : data.activeRole === 'engineering'
                ? 'engineering'
                : data.activeRole === 'manager'
                  ? 'manager'
                  : 'produksi',
        };
      });
      onMembers(list);
    },
    (error) => {
      console.error('Members listener error at', path, error);
    }
  );
}

function mapPicEngUserDoc(data: DocumentData, fallbackId: string, fallbackWorkspaceId: string): PicEngUser {
  const rawSection = typeof data.defaultSection === 'string' ? data.defaultSection : '';
  const defaultSections = normalizePicUserSections(data.defaultSections, rawSection);
  const defaultSection: EngSectionId | '' =
    defaultSections[0] || (isValidEngSectionId(rawSection) ? rawSection : '');
  const name = String(data.name || '').trim() || 'PIC ENG';
  return {
    id: String(data.id || fallbackId),
    workspaceId: String(data.workspaceId || fallbackWorkspaceId),
    name,
    nameKey: String(data.nameKey || normalizeMpNameKey(name)),
    userCode: String(data.userCode || ''),
    defaultSection,
    defaultSections,
    active: data.active !== false,
    createdAtMs: timestampToMs(data.createdAt) || Date.now(),
    updatedAtMs: timestampToMs(data.updatedAt) || timestampToMs(data.createdAt) || Date.now(),
  };
}

export function subscribeWorkspacePicUsers(
  workspaceId: string,
  onUsers: (users: PicEngUser[]) => void
): () => void {
  const path = `workspaces/${workspaceId}/picUsers`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'picUsers'),
    where('workspaceId', '==', workspaceId),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapPicEngUserDoc(d.data(), d.id, workspaceId))
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'id'));
      onUsers(list);
    },
    (error) => {
      console.error('PicUsers listener error at', path, error);
    }
  );
}

async function syncPersonalPicCredential(
  workspaceId: string,
  workspaceName: string,
  actorCode: string,
  picUserId: string,
  userCode: string
): Promise<void> {
  if (!/^[0-9]{4}$/.test(userCode)) return;
  const fullCode = `00${userCode}`;
  try {
    const credRef = doc(db, 'credentials', fullCode);
    const existing = await getDoc(credRef);
    const payload = {
      code: fullCode,
      workspaceId,
      role: 'pic_eng',
      workspaceName: (workspaceName || 'ENDOC Workspace').trim().slice(0, 80),
      picUserId,
      actorCode,
      createdAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(credRef, payload);
    } else if (existing.data().workspaceId === workspaceId) {
      await updateDoc(credRef, payload);
    }
  } catch (err) {
    // Non-blocking: picUsers lookup still serves as fallback on default workspace
    console.warn('Could not sync 00XXXX credential index:', err);
  }
}

export async function createPicEngUserInFirestore(
  workspaceId: string,
  actorCode: string,
  payload: {
    name: string;
    defaultSection?: EngSectionId | '';
    defaultSections?: EngSectionId[];
    existingCodes?: string[];
    workspaceName?: string;
  }
): Promise<PicEngUser> {
  const cleanName = (formatCanonicalMpName(payload.name) || payload.name.trim()).slice(0, 80);
  const nameKey = normalizeMpNameKey(cleanName).slice(0, 80);
  const picUserId = generateEntityId('PIC');
  const userCode = generateFourDigitUserCode(payload.existingCodes);
  const defaultSections = normalizePicUserSections(
    payload.defaultSections,
    payload.defaultSection
  );
  const defaultSection: EngSectionId | '' = defaultSections[0] || '';
  const path = `workspaces/${workspaceId}/picUsers/${picUserId}`;

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'picUsers', picUserId), {
      id: picUserId,
      workspaceId,
      name: cleanName,
      nameKey,
      userCode,
      defaultSection,
      defaultSections,
      active: true,
      actorCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await syncPersonalPicCredential(
      workspaceId,
      payload.workspaceName || 'ENDOC Workspace',
      actorCode,
      picUserId,
      userCode
    );
    const now = Date.now();
    return {
      id: picUserId,
      workspaceId,
      name: cleanName,
      nameKey,
      userCode,
      defaultSection,
      defaultSections,
      active: true,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePicEngUserInFirestore(
  workspaceId: string,
  actorCode: string,
  picUserId: string,
  updates: {
    name?: string;
    defaultSection?: EngSectionId | '';
    defaultSections?: EngSectionId[];
    active?: boolean;
  }
): Promise<void> {
  const path = `workspaces/${workspaceId}/picUsers/${picUserId}`;
  const patch: Record<string, unknown> = {
    actorCode,
    updatedAt: serverTimestamp(),
  };
  if (typeof updates.name === 'string') {
    const cleanName = (formatCanonicalMpName(updates.name) || updates.name.trim()).slice(0, 80);
    patch.name = cleanName;
    patch.nameKey = normalizeMpNameKey(cleanName).slice(0, 80);
  }
  if (Array.isArray(updates.defaultSections)) {
    const normalized = normalizePicUserSections(updates.defaultSections);
    patch.defaultSections = normalized;
    patch.defaultSection = normalized[0] || '';
  } else if (typeof updates.defaultSection === 'string') {
    const single: EngSectionId | '' = isValidEngSectionId(updates.defaultSection)
      ? updates.defaultSection
      : '';
    patch.defaultSection = single;
    patch.defaultSections = single ? [single] : [];
  }
  if (typeof updates.active === 'boolean') {
    patch.active = updates.active;
  }

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'picUsers', picUserId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePicEngUserInFirestore(
  workspaceId: string,
  actorCode: string,
  user: PicEngUser
): Promise<void> {
  const path = `workspaces/${workspaceId}/picUsers/${user.id}`;
  const docRef = doc(db, 'workspaces', workspaceId, 'picUsers', user.id);
  try {
    if (user.active) {
      await updateDoc(docRef, {
        active: false,
        actorCode,
        updatedAt: serverTimestamp(),
      });
    }
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchTicketPhoto(
  workspaceId: string,
  photoId: string
): Promise<string | null> {
  const path = `workspaces/${workspaceId}/ticketPhotos/${photoId}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', workspaceId, 'ticketPhotos', photoId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.dataUrl === 'string' ? data.dataUrl : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function uploadPhotoDoc(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  ticketId: string,
  kind: 'prod' | 'eng' | 'evidence',
  dataUrl: string
): Promise<string> {
  const photoId = generateEntityId(`PH-${kind.toUpperCase()}`);
  const path = `workspaces/${workspaceId}/ticketPhotos/${photoId}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'ticketPhotos', photoId), {
      id: photoId,
      workspaceId,
      ticketId,
      kind,
      dataUrl,
      actorCode,
      uploadedByUid: sessionId,
      createdAt: serverTimestamp(),
    });
    return photoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markTicketReadInFirestore(
  workspaceId: string,
  ticket: Ticket,
  role: Role,
  actorCode: string
): Promise<{ engViewedAtMs?: number; prodReceivedAtMs?: number } | null> {
  if (ticket.isDeleted || role === 'pic_eng' || role === 'manager') return null;
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  try {
    if (role === 'produksi') {
      const needsReceivedStamp = ticket.status === 'solved' && !ticket.prodReceivedAtMs;
      if (!ticket.unreadForProd && !needsReceivedStamp) return null;

      const stampMs = Date.now();
      const updatePayload: Record<string, unknown> = {
        unreadForProd: false,
        actorCode,
        updatedAt: serverTimestamp(),
      };
      if (needsReceivedStamp) {
        updatePayload.prodReceivedAtMs = stampMs;
      }
      await updateDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id), updatePayload);
      return needsReceivedStamp ? { prodReceivedAtMs: stampMs } : {};
    } else {
      const needsEngViewedStamp = !ticket.engViewedAtMs;
      if (!ticket.unreadForEng && !needsEngViewedStamp) return null;

      const stampMs = Date.now();
      const updatePayload: Record<string, unknown> = {
        unreadForEng: false,
        actorCode,
        updatedAt: serverTimestamp(),
      };
      if (needsEngViewedStamp) {
        updatePayload.engViewedAtMs = stampMs;
      }
      await updateDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id), updatePayload);
      return needsEngViewedStamp ? { engViewedAtMs: stampMs } : {};
    }
  } catch (error) {
    console.warn('Mark read failed at', path, error);
    return null;
  }
}

export async function createTicketInFirestore(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  payload: {
    prodDept: ProdDept;
    assyNo: string;
    cctNo: string;
    wpNo: string;
    priority: TicketPriority;
    prodPic: string;
    rawText: string;
    tags: string[];
    prodPhotoDataUrl: string | null;
  }
): Promise<{ ticketId: string; prodPhotoId: string }> {
  const ticketId = generateEntityId('NG');
  const messageId = generateEntityId('MSG');
  const ticketPath = `workspaces/${workspaceId}/tickets/${ticketId}`;
  const now = Date.now();

  let prodPhotoId = '';
  if (payload.prodPhotoDataUrl) {
    prodPhotoId = await uploadPhotoDoc(
      workspaceId,
      sessionId,
      actorCode,
      ticketId,
      'prod',
      payload.prodPhotoDataUrl
    );
  }

  const cleanDept: ProdDept = isValidProdDept(payload.prodDept) ? payload.prodDept : 'HA';
  const cleanTags =
    payload.tags.length > 0
      ? payload.tags.slice(0, 10).map((t) => t.trim().slice(0, 60)).filter(Boolean)
      : [FALLBACK_TAG];
  const cleanAssy = payload.assyNo.trim().slice(0, 60) || '-';
  const cleanCct = payload.cctNo.trim().slice(0, 60) || '-';
  const cleanWp = payload.wpNo.trim().slice(0, 40);
  const cleanRaw = payload.rawText.trim().slice(0, 2000) || '-';
  const cleanProdPic = payload.prodPic.trim().slice(0, 80) || 'Customer';

  const commitCreateBatch = async () => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticketId), {
      id: ticketId,
      workspaceId,
      prodDept: cleanDept,
      assyNo: cleanAssy,
      cctNo: cleanCct,
      wpNo: cleanWp,
      priority: payload.priority,
      prodPic: cleanProdPic,
      rawText: cleanRaw,
      hasProdPhoto: Boolean(prodPhotoId),
      prodPhotoId,
      status: 'pending',
      tags: cleanTags.length > 0 ? cleanTags : [FALLBACK_TAG],
      revisionNote: '',
      revisionReply: '',
      revisionRequestedBy: '',
      revisionRequestedAt: null,
      engPic: '',
      engSolution: '',
      hasEngPhoto: false,
      engPhotoId: '',
      reportedAtMs: now,
      engViewedAtMs: null,
      validatedAtMs: null,
      validatedAt: null,
      prodReceivedAtMs: null,
      lastSenderRole: 'produksi',
      lastSenderName: cleanProdPic,
      lastMessagePreview: makePreview(cleanRaw),
      lastMessageAtMs: now,
      messageCount: 1,
      solveCount: 0,
      attachmentCount: prodPhotoId ? 1 : 0,
      unreadForProd: false,
      unreadForEng: true,
      isDeleted: false,
      deletedAtMs: null,
      affectedSections: [],
      sectionStates: {},
      affectedSectionsUpdatedAtMs: null,
      affectedSectionsBy: '',
      adminSectionMonitoringPending: false,
      adminSectionPendingNote: '',
      actorCode,
      createdByUid: sessionId.slice(0, 128) || 'system',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticketId, 'messages', messageId), {
      id: messageId,
      workspaceId,
      ticketId,
      senderRole: 'produksi',
      senderName: cleanProdPic,
      body: cleanRaw,
      kind: 'report',
      hasPhoto: Boolean(prodPhotoId),
      photoId: prodPhotoId,
      sentAtMs: now,
      actorCode,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  };

  try {
    try {
      await commitCreateBatch();
    } catch (firstError) {
      if (workspaceId === DEFAULT_WORKSPACE_ID && isPermissionDeniedError(firstError)) {
        await ensureDefaultWorkspaceExists();
        await commitCreateBatch();
      } else {
        throw firstError;
      }
    }
    void recordTicketAuditLog(workspaceId, ticketId, actorCode, {
      action: 'ticket_created',
      actorRole: 'produksi',
      actorName: cleanProdPic,
      summary: `Laporan NG dibuat untuk Assy ${cleanAssy} / CCT ${cleanCct}`,
      detail: `Dept ${cleanDept} · Prioritas ${payload.priority.toUpperCase()} · Kategori: ${cleanTags.join(', ')}`,
      occurredAtMs: now,
    });
    return { ticketId, prodPhotoId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ticketPath);
  }
}

export async function requestTicketRevision(
  workspaceId: string,
  sessionId: string,
  ticket: Ticket,
  actorCode: string,
  payload: {
    revisionRequestedBy: string;
    revisionNote: string;
    photoDataUrl?: string | null;
    keepPhotoId?: string;
    isRevision?: boolean;
    existingMessages?: ThreadMessage[];
  }
): Promise<{ newPhotoId: string | null }> {
  if (ticket.status === 'solved') {
    throw new Error('Masalah yang sudah berstatus Solved tidak dapat direvisi lagi.');
  }
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  const messageId = generateEntityId('MSG');
  const now = Date.now();
  const cleanNote = payload.revisionNote.trim().slice(0, 1000);
  const cleanSender = payload.revisionRequestedBy.trim().slice(0, 80) || 'Engineering';

  let newPhotoId: string | null = null;
  if (payload.photoDataUrl) {
    newPhotoId = await uploadPhotoDoc(
      workspaceId,
      sessionId,
      actorCode,
      ticket.id,
      'eng',
      payload.photoDataUrl
    );
  }

  const effectivePhotoId = newPhotoId || payload.keepPhotoId || '';
  const hasPersistedEngNeedInfo = (payload.existingMessages || []).some(
    (m) => m.senderRole === 'engineering' && m.kind === 'need_info'
  );
  const shouldBackfillLegacyNeedInfo =
    Boolean(ticket.revisionNote.trim()) && !hasPersistedEngNeedInfo;
  const markAsRevision =
    payload.isRevision !== undefined
      ? Boolean(payload.isRevision)
      : hasPersistedEngNeedInfo || shouldBackfillLegacyNeedInfo;
  const storedBody = (markAsRevision ? `${REVISION_BODY_PREFIX}${cleanNote}` : cleanNote).slice(
    0,
    3000
  );
  const addedMessageCount = shouldBackfillLegacyNeedInfo ? 2 : 1;

  const commitRevisionBatch = async (baseMessageCount: number, baseAttachmentCount: number) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id), {
      status: 'need_info',
      revisionNote: cleanNote,
      revisionRequestedBy: cleanSender,
      revisionRequestedAt: serverTimestamp(),
      lastSenderRole: 'engineering',
      lastSenderName: cleanSender,
      lastMessagePreview: makePreview(cleanNote),
      lastMessageAtMs: now,
      messageCount: Math.min(500, (baseMessageCount || 1) + addedMessageCount),
      attachmentCount: Math.min(200, (baseAttachmentCount || 0) + (newPhotoId ? 1 : 0)),
      unreadForProd: true,
      unreadForEng: false,
      actorCode,
      updatedAt: serverTimestamp(),
    });

    if (shouldBackfillLegacyNeedInfo) {
      const legacyId = generateEntityId('MSG');
      batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', legacyId), {
        id: legacyId,
        workspaceId,
        ticketId: ticket.id,
        senderRole: 'engineering',
        senderName: (ticket.revisionRequestedBy || ticket.engPic || 'Engineering').slice(0, 80),
        body: ticket.revisionNote.trim().slice(0, 3000),
        kind: 'need_info',
        hasPhoto: false,
        photoId: '',
        sentAtMs: ticket.revisionRequestedAtMs || Math.max(1, now - 2000),
        actorCode,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', messageId), {
      id: messageId,
      workspaceId,
      ticketId: ticket.id,
      senderRole: 'engineering',
      senderName: cleanSender,
      body: storedBody,
      kind: 'need_info',
      hasPhoto: Boolean(effectivePhotoId),
      photoId: effectivePhotoId,
      sentAtMs: now,
      actorCode,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  };

  try {
    await commitRevisionBatch(ticket.messageCount || 1, ticket.attachmentCount || 0);
    void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
      action: 'need_info_requested',
      actorRole: 'engineering',
      actorName: cleanSender,
      summary: 'Admin ENG meminta klarifikasi (Need Info)',
      detail: cleanNote.slice(0, 300),
      occurredAtMs: now,
    });
    return { newPhotoId };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        const { currentTicket } = await recreateTicketAsPendingKeepingSubcollections(
          workspaceId,
          sessionId,
          actorCode,
          ticket
        );
        await commitRevisionBatch(
          currentTicket.messageCount || ticket.messageCount || 1,
          currentTicket.attachmentCount || ticket.attachmentCount || 0
        );
        void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
          action: 'need_info_requested',
          actorRole: 'engineering',
          actorName: cleanSender,
          summary: 'Admin ENG meminta klarifikasi (Need Info)',
          detail: cleanNote.slice(0, 300),
          occurredAtMs: now,
        });
        return { newPhotoId };
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitProductionClarification(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  ticket: Ticket,
  payload: {
    senderName?: string;
    rawText: string;
    revisionReply: string;
    priority: TicketPriority;
    tags: string[];
    newProdPhotoDataUrl: string | null;
    removeProdPhoto: boolean;
    keepPhotoId?: string;
    isRevision?: boolean;
    existingMessages?: ThreadMessage[];
  }
): Promise<{ newProdPhotoId: string | null }> {
  if (ticket.status === 'solved' && payload.isRevision) {
    throw new Error('Masalah yang sudah berstatus Solved tidak dapat diedit revisi.');
  }
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  const messageId = generateEntityId('MSG');
  const now = Date.now();
  let prodPhotoId = payload.keepPhotoId !== undefined ? payload.keepPhotoId : ticket.prodPhotoId;
  let hasProdPhoto = Boolean(prodPhotoId);
  let newProdPhotoId: string | null = null;

  if (payload.newProdPhotoDataUrl) {
    prodPhotoId = await uploadPhotoDoc(
      workspaceId,
      sessionId,
      actorCode,
      ticket.id,
      'prod',
      payload.newProdPhotoDataUrl
    );
    hasProdPhoto = true;
    newProdPhotoId = prodPhotoId;
  } else if (payload.removeProdPhoto) {
    prodPhotoId = '';
    hasProdPhoto = false;
  }

  const cleanTags =
    payload.tags.length > 0
      ? payload.tags.slice(0, 10).map((t) => t.trim().slice(0, 60)).filter(Boolean)
      : [FALLBACK_TAG];
  const cleanReply = payload.revisionReply.trim().slice(0, 1500);
  const cleanSender = (payload.senderName || ticket.prodPic || 'Customer').trim().slice(0, 80);
  const nextAttachmentCount = Math.min(
    200,
    (ticket.attachmentCount || 0) + (newProdPhotoId ? 1 : 0)
  );
  const isReopenFromSolved = ticket.status === 'solved';
  const roundsForLock = groupMessagesIntoRounds(ticket, payload.existingMessages || []);
  const latestRoundForLock = roundsForLock[roundsForLock.length - 1] || null;
  const isLockedAfterEngResponse =
    isReopenFromSolved ||
    ticket.status === 'need_info' ||
    Boolean(latestRoundForLock && latestRoundForLock.engMessages.length > 0);

  const hasPersistedReport = (payload.existingMessages || []).some((m) => m.kind === 'report');
  const shouldBackfillLegacyReport = !hasPersistedReport && Boolean(ticket.rawText.trim());
  const addedMessageCount = shouldBackfillLegacyReport ? 2 : 1;
  const markAsRevision = !isLockedAfterEngResponse && Boolean(payload.isRevision);
  const storedBody = (markAsRevision ? `${REVISION_BODY_PREFIX}${cleanReply}` : cleanReply).slice(
    0,
    3000
  );
  const effectiveHasProdPhoto = isLockedAfterEngResponse
    ? ticket.hasProdPhoto || Boolean(newProdPhotoId)
    : hasProdPhoto;
  const effectiveProdPhotoId = isLockedAfterEngResponse
    ? newProdPhotoId || ticket.prodPhotoId
    : prodPhotoId;
  const msgPhotoId = newProdPhotoId || (markAsRevision && effectiveHasProdPhoto ? effectiveProdPhotoId : '');

  const commitClarificationBatch = async (useReopenUpdate: boolean) => {
    const batch = writeBatch(db);
    if (useReopenUpdate) {
      batch.update(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id), {
        status: 'pending',
        revisionReply: cleanReply,
        priority: payload.priority,
        tags: cleanTags.length > 0 ? cleanTags : [FALLBACK_TAG],
        hasProdPhoto,
        prodPhotoId,
        engViewedAtMs: null,
        prodReceivedAtMs: null,
        lastSenderRole: 'produksi',
        lastSenderName: cleanSender,
        lastMessagePreview: makePreview(cleanReply),
        lastMessageAtMs: now,
        messageCount: Math.min(500, (ticket.messageCount || 1) + addedMessageCount),
        attachmentCount: nextAttachmentCount,
        unreadForProd: false,
        unreadForEng: true,
        actorCode,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id), {
        status: 'pending',
        rawText: isReopenFromSolved || isLockedAfterEngResponse
          ? ticket.rawText
          : payload.rawText.trim().slice(0, 2000),
        revisionReply: cleanReply,
        priority: isReopenFromSolved
          ? payload.priority
          : isLockedAfterEngResponse
            ? ticket.priority
            : payload.priority,
        tags: cleanTags.length > 0 ? cleanTags : [FALLBACK_TAG],
        hasProdPhoto: isReopenFromSolved ? hasProdPhoto : effectiveHasProdPhoto,
        prodPhotoId: isReopenFromSolved ? prodPhotoId : effectiveProdPhotoId,
        lastSenderRole: 'produksi',
        lastSenderName: cleanSender,
        lastMessagePreview: makePreview(cleanReply || payload.rawText),
        lastMessageAtMs: now,
        messageCount: Math.min(500, (ticket.messageCount || 1) + addedMessageCount),
        attachmentCount: nextAttachmentCount,
        unreadForProd: false,
        unreadForEng: true,
        actorCode,
        updatedAt: serverTimestamp(),
      });
    }

    if (shouldBackfillLegacyReport) {
      const legacyReportId = generateEntityId('MSG');
      batch.set(
        doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', legacyReportId),
        {
          id: legacyReportId,
          workspaceId,
          ticketId: ticket.id,
          senderRole: 'produksi',
          senderName: (ticket.prodPic || 'Customer').slice(0, 80),
          body: ticket.rawText.trim().slice(0, 3000),
          kind: 'report',
          hasPhoto: Boolean(ticket.hasProdPhoto && ticket.prodPhotoId),
          photoId: ticket.hasProdPhoto ? ticket.prodPhotoId : '',
          sentAtMs: ticket.reportedAtMs || Math.max(1, now - 5000),
          actorCode,
          createdAt: serverTimestamp(),
        }
      );
    }

    batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', messageId), {
      id: messageId,
      workspaceId,
      ticketId: ticket.id,
      senderRole: 'produksi',
      senderName: cleanSender,
      body: storedBody,
      kind: 'reply',
      hasPhoto: Boolean(msgPhotoId),
      photoId: msgPhotoId,
      sentAtMs: now,
      actorCode,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  };

  try {
    await commitClarificationBatch(isReopenFromSolved);
    void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
      action: isReopenFromSolved ? 'ticket_reopened' : 'customer_replied',
      actorRole: 'produksi',
      actorName: cleanSender,
      summary: isReopenFromSolved
        ? 'Customer membuka kembali tiket dari Solved ke Pending'
        : 'Customer mengirim balasan klarifikasi',
      detail: (cleanReply || payload.rawText).slice(0, 300),
      occurredAtMs: now,
    });
    return { newProdPhotoId };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await recreateTicketAsPendingKeepingSubcollections(
          workspaceId,
          sessionId,
          actorCode,
          ticket,
          {
            priority: isReopenFromSolved
              ? payload.priority
              : isLockedAfterEngResponse
                ? ticket.priority
                : payload.priority,
            tags: cleanTags.length > 0 ? cleanTags : [FALLBACK_TAG],
            rawText:
              isReopenFromSolved || isLockedAfterEngResponse
                ? ticket.rawText
                : payload.rawText.trim().slice(0, 2000),
            hasProdPhoto: isReopenFromSolved ? hasProdPhoto : effectiveHasProdPhoto,
            prodPhotoId: isReopenFromSolved ? prodPhotoId : effectiveProdPhotoId,
          }
        );
        await commitClarificationBatch(false);
        void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
          action: isReopenFromSolved ? 'ticket_reopened' : 'customer_replied',
          actorRole: 'produksi',
          actorName: cleanSender,
          summary: isReopenFromSolved
            ? 'Customer membuka kembali tiket dari Solved ke Pending'
            : 'Customer mengirim balasan klarifikasi',
          detail: (cleanReply || payload.rawText).slice(0, 300),
          occurredAtMs: now,
        });
        return { newProdPhotoId };
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function validateAndSolveTicket(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  ticket: Ticket,
  payload: {
    engPic: string;
    engSolution: string;
    tags: string[];
    engPhotoDataUrl: string | null;
    keepExistingEngPhoto: boolean;
    keepPhotoId?: string;
    isRevision?: boolean;
    existingMessages?: ThreadMessage[];
  }
): Promise<{ newEngPhotoId: string | null }> {
  if (ticket.status === 'solved') {
    throw new Error('Masalah yang sudah berstatus Solved tidak dapat direvisi lagi.');
  }
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  const messageId = generateEntityId('MSG');
  const now = Date.now();
  const basePhotoId = payload.keepPhotoId || ticket.engPhotoId;
  let engPhotoId = payload.keepExistingEngPhoto ? basePhotoId : '';
  let hasEngPhoto = payload.keepExistingEngPhoto && Boolean(basePhotoId);
  let newEngPhotoId: string | null = null;

  if (payload.engPhotoDataUrl) {
    engPhotoId = await uploadPhotoDoc(
      workspaceId,
      sessionId,
      actorCode,
      ticket.id,
      'eng',
      payload.engPhotoDataUrl
    );
    hasEngPhoto = true;
    newEngPhotoId = engPhotoId;
  }

  const cleanTags =
    payload.tags.length > 0
      ? payload.tags.slice(0, 10).map((t) => t.trim().slice(0, 60)).filter(Boolean)
      : [FALLBACK_TAG];
  const cleanEngPic = payload.engPic.trim().slice(0, 80);
  const cleanSolution = payload.engSolution.trim().slice(0, 2900);

  const hasPersistedEngSolution = (payload.existingMessages || []).some(
    (m) => m.senderRole === 'engineering' && m.kind === 'solution'
  );
  const shouldBackfillLegacySolution =
    Boolean(ticket.engSolution.trim()) && !hasPersistedEngSolution;
  const markAsRevision =
    payload.isRevision !== undefined
      ? Boolean(payload.isRevision)
      : hasPersistedEngSolution || shouldBackfillLegacySolution;
  const storedBody = (
    markAsRevision ? `${REVISION_BODY_PREFIX}${cleanSolution}` : cleanSolution
  ).slice(0, 3000);
  const addedMessageCount = shouldBackfillLegacySolution ? 2 : 1;

  const nextSolveCount = Math.min(100, (ticket.solveCount || 0) + 1);
  const nextAttachmentCount = Math.min(
    200,
    (ticket.attachmentCount || 0) + (newEngPhotoId ? 1 : 0)
  );

  const baseFields = {
    engPic: cleanEngPic,
    engSolution: cleanSolution,
    tags: cleanTags.length > 0 ? cleanTags : [FALLBACK_TAG],
    hasEngPhoto,
    engPhotoId,
    validatedAt: serverTimestamp(),
    prodReceivedAtMs: null,
    lastSenderRole: 'engineering',
    lastSenderName: cleanEngPic,
    lastMessagePreview: makePreview(cleanSolution),
    lastMessageAtMs: now,
    messageCount: Math.min(500, (ticket.messageCount || 1) + addedMessageCount),
    solveCount: nextSolveCount,
    attachmentCount: nextAttachmentCount,
    unreadForProd: true,
    unreadForEng: false,
    actorCode,
    updatedAt: serverTimestamp(),
  };

  const commitSolveBatch = async (solveCountOverride?: number) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id), {
      status: 'solved',
      ...baseFields,
      solveCount: solveCountOverride ?? nextSolveCount,
    });

    if (shouldBackfillLegacySolution) {
      const legacySolId = generateEntityId('MSG');
      batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', legacySolId), {
        id: legacySolId,
        workspaceId,
        ticketId: ticket.id,
        senderRole: 'engineering',
        senderName: (ticket.engPic || 'Engineering').slice(0, 80),
        body: ticket.engSolution.trim().slice(0, 3000),
        kind: 'solution',
        hasPhoto: Boolean(ticket.hasEngPhoto && ticket.engPhotoId),
        photoId: ticket.hasEngPhoto ? ticket.engPhotoId : '',
        sentAtMs: ticket.validatedAtMs || Math.max(1, now - 3000),
        actorCode,
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', messageId), {
      id: messageId,
      workspaceId,
      ticketId: ticket.id,
      senderRole: 'engineering',
      senderName: cleanEngPic,
      body: storedBody,
      kind: 'solution',
      hasPhoto: Boolean(newEngPhotoId || (hasEngPhoto && engPhotoId)),
      photoId: newEngPhotoId || (hasEngPhoto ? engPhotoId : ''),
      sentAtMs: now,
      actorCode,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  };

  try {
    await commitSolveBatch();
    void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
      action: 'ticket_validated',
      actorRole: 'engineering',
      actorName: cleanEngPic,
      summary: 'Admin ENG memvalidasi & menutup tiket (Solved)',
      detail: cleanSolution.slice(0, 350),
      occurredAtMs: now,
    });
    return { newEngPhotoId };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        const { currentTicket } = await recreateTicketAsPendingKeepingSubcollections(
          workspaceId,
          sessionId,
          actorCode,
          ticket
        );
        const resolvedSolveCount = Math.min(
          100,
          Math.max(ticket.solveCount || 0, currentTicket.solveCount || 0) + 1
        );
        await commitSolveBatch(resolvedSolveCount);
        void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
          action: 'ticket_validated',
          actorRole: 'engineering',
          actorName: cleanEngPic,
          summary: 'Admin ENG memvalidasi & menutup tiket (Solved)',
          detail: cleanSolution.slice(0, 350),
          occurredAtMs: now,
        });
        return { newEngPhotoId };
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function assignTicketAffectedSectionsInFirestore(
  workspaceId: string,
  ticket: Ticket,
  actorCode: string,
  adminPicName: string,
  selectedSections: EngSectionId[],
  sectionPicAssignments?: SectionPicAssignmentMap
): Promise<{ autoValidated: boolean }> {
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  const ticketRef = doc(db, 'workspaces', workspaceId, 'tickets', ticket.id);
  const now = Date.now();
  const dedupedSections: EngSectionId[] = Array.from(
    new Set(selectedSections.filter(isValidEngSectionId))
  ).slice(0, 10);

  const nextSectionStates = sanitizeSectionStatesMap(
    dedupedSections,
    ticket.sectionStates,
    now
  );

  if (sectionPicAssignments) {
    for (const sec of dedupedSections) {
      if (!(sec in sectionPicAssignments)) continue;
      const current = nextSectionStates[sec] || createEmptySectionState(now);
      const assignment = sectionPicAssignments[sec];
      if (assignment && assignment.picName.trim()) {
        nextSectionStates[sec] = {
          ...current,
          assignedPicName: assignment.picName.trim().slice(0, 80),
          ...(assignment.picUserId.trim()
            ? { assignedPicUserId: assignment.picUserId.trim().slice(0, 128) }
            : {}),
        };
      } else {
        const { assignedPicName: _rmName, assignedPicUserId: _rmId, ...rest } = current;
        nextSectionStates[sec] = rest;
      }
    }
  }

  const formatSectionWithPic = (sec: EngSectionId): string => {
    const label = getEngSectionLabel(sec);
    const assigned = nextSectionStates[sec]?.assignedPicName;
    return assigned ? `${label} (PIC: ${assigned})` : label;
  };

  const cleanAdminPic = adminPicName.trim().slice(0, 80) || ticket.engPic || 'Admin ENG';
  const shouldAutoValidate =
    !ticket.isDeleted &&
    ticket.status !== 'solved' &&
    areAllAffectedSectionsClosed(dedupedSections, nextSectionStates);

  try {
    if (shouldAutoValidate) {
      const compiled = buildAutoValidationFromSectionRemarks(
        dedupedSections,
        nextSectionStates,
        cleanAdminPic
      );
      const messageId = generateEntityId('MSG');
      const nextMessageCount = Math.min(500, (ticket.messageCount || 1) + 1);
      const nextSolveCount = Math.min(100, (ticket.solveCount || 0) + 1);

      const batch = writeBatch(db);
      batch.update(ticketRef, {
        affectedSections: dedupedSections,
        sectionStates: nextSectionStates,
        affectedSectionsUpdatedAtMs: now,
        affectedSectionsBy: cleanAdminPic,
        engViewedAtMs: ticket.engViewedAtMs || now,
        status: 'solved',
        engPic: compiled.engPic,
        engSolution: compiled.engSolution,
        hasEngPhoto: Boolean(compiled.evidencePhotoId),
        engPhotoId: compiled.evidencePhotoId,
        validatedAt: serverTimestamp(),
        validatedAtMs: now,
        prodReceivedAtMs: null,
        lastSenderRole: 'engineering',
        lastSenderName: compiled.engPic,
        lastMessagePreview: makePreview(compiled.engSolution),
        lastMessageAtMs: now,
        messageCount: nextMessageCount,
        solveCount: nextSolveCount,
        unreadForProd: true,
        unreadForEng: false,
        actorCode,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', messageId), {
        id: messageId,
        workspaceId,
        ticketId: ticket.id,
        senderRole: 'engineering',
        senderName: compiled.engPic,
        body: compiled.engSolution,
        kind: 'solution',
        hasPhoto: Boolean(compiled.evidencePhotoId),
        photoId: compiled.evidencePhotoId,
        sentAtMs: now,
        actorCode,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      const prevSet = new Set(ticket.affectedSections || []);
      const nextSet = new Set(dedupedSections);
      const addedSec = dedupedSections.filter((s) => !prevSet.has(s)).map(getEngSectionLabel);
      const removedSec = (ticket.affectedSections || [])
        .filter((s) => !nextSet.has(s))
        .map(getEngSectionLabel);
      const diffParts: string[] = [];
      if (addedSec.length > 0) diffParts.push(`+ ${addedSec.join(', ')}`);
      if (removedSec.length > 0) diffParts.push(`- ${removedSec.join(', ')}`);
      diffParts.push(
        `Aktif (${dedupedSections.length}): ${dedupedSections.map(formatSectionWithPic).join(', ')}`
      );
      void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
        action: 'sections_updated',
        actorRole: 'engineering',
        actorName: cleanAdminPic,
        summary: `Section terdampak diperbarui (${dedupedSections.length} section)`,
        detail: diffParts.join(' · '),
        occurredAtMs: now,
      });
      void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
        action: 'ticket_auto_validated',
        actorRole: 'engineering',
        actorName: compiled.engPic,
        summary: 'Auto-validasi terkirim ke Customer (semua section Close)',
        detail: compiled.engSolution.slice(0, 350),
        occurredAtMs: now + 1,
      });
      return { autoValidated: true };
    }

    await updateDoc(ticketRef, {
      affectedSections: dedupedSections,
      sectionStates: nextSectionStates,
      affectedSectionsUpdatedAtMs: now,
      affectedSectionsBy: cleanAdminPic,
      engViewedAtMs: ticket.engViewedAtMs || now,
      unreadForEng: false,
      actorCode,
      updatedAt: serverTimestamp(),
    });
    const prevSet = new Set(ticket.affectedSections || []);
    const nextSet = new Set(dedupedSections);
    const addedSec = dedupedSections.filter((s) => !prevSet.has(s)).map(formatSectionWithPic);
    const removedSec = (ticket.affectedSections || [])
      .filter((s) => !nextSet.has(s))
      .map(getEngSectionLabel);
    const diffParts: string[] = [];
    if (addedSec.length > 0) diffParts.push(`+ ${addedSec.join(', ')}`);
    if (removedSec.length > 0) diffParts.push(`- ${removedSec.join(', ')}`);
    diffParts.push(
      dedupedSections.length > 0
        ? `Aktif (${dedupedSections.length}): ${dedupedSections.map(formatSectionWithPic).join(', ')}`
        : 'Semua section dikosongkan'
    );
    void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
      action: 'sections_updated',
      actorRole: 'engineering',
      actorName: cleanAdminPic,
      summary: `Section terdampak diperbarui (${dedupedSections.length} section)`,
      detail: diffParts.join(' · '),
      occurredAtMs: now,
    });
    return { autoValidated: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        const { currentTicket, prodCode, engCode } =
          await recreateTicketAsPendingKeepingSubcollections(
            workspaceId,
            ticket.createdByUid || actorCode || 'admin-eng',
            actorCode,
            ticket,
            {
              affectedSections: dedupedSections,
              sectionStates: nextSectionStates,
              affectedSectionsBy: cleanAdminPic,
              unreadForEng: false,
            }
          );

        if (currentTicket.status === 'need_info' && currentTicket.revisionNote.trim()) {
          await updateDoc(ticketRef, {
            status: 'need_info',
            revisionNote: currentTicket.revisionNote.slice(0, 1000),
            revisionRequestedBy: (currentTicket.revisionRequestedBy || 'Engineering').slice(0, 80),
            revisionRequestedAt: serverTimestamp(),
            lastSenderRole: currentTicket.lastSenderRole,
            lastSenderName: currentTicket.lastSenderName.slice(0, 80),
            lastMessagePreview: currentTicket.lastMessagePreview.slice(0, 260),
            lastMessageAtMs: currentTicket.lastMessageAtMs || Date.now(),
            messageCount: Math.max(1, Math.min(500, currentTicket.messageCount || 1)),
            attachmentCount: Math.max(0, Math.min(200, currentTicket.attachmentCount || 0)),
            unreadForProd: currentTicket.unreadForProd,
            unreadForEng: false,
            actorCode: engCode,
            updatedAt: serverTimestamp(),
          });
        } else if (
          currentTicket.status === 'solved' &&
          currentTicket.engPic.trim() &&
          currentTicket.engSolution.trim()
        ) {
          const cleanTags =
            currentTicket.tags.length > 0 ? currentTicket.tags.slice(0, 10) : [FALLBACK_TAG];
          await updateDoc(ticketRef, {
            status: 'solved',
            engPic: currentTicket.engPic.slice(0, 80),
            engSolution: currentTicket.engSolution.slice(0, 3000),
            tags: cleanTags,
            hasEngPhoto: currentTicket.hasEngPhoto,
            engPhotoId: currentTicket.engPhotoId,
            validatedAt: serverTimestamp(),
            prodReceivedAtMs: null,
            lastSenderRole: currentTicket.lastSenderRole,
            lastSenderName: currentTicket.lastSenderName.slice(0, 80),
            lastMessagePreview: currentTicket.lastMessagePreview.slice(0, 260),
            lastMessageAtMs: currentTicket.lastMessageAtMs || Date.now(),
            messageCount: Math.max(1, Math.min(500, currentTicket.messageCount || 1)),
            solveCount: Math.max(1, Math.min(100, currentTicket.solveCount || 1)),
            attachmentCount: Math.max(0, Math.min(200, currentTicket.attachmentCount || 0)),
            unreadForProd: currentTicket.prodReceivedAtMs ? false : currentTicket.unreadForProd,
            unreadForEng: false,
            actorCode: engCode,
            updatedAt: serverTimestamp(),
          });
          if (currentTicket.prodReceivedAtMs) {
            await updateDoc(ticketRef, {
              unreadForProd: false,
              prodReceivedAtMs: currentTicket.prodReceivedAtMs,
              actorCode: prodCode,
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (currentTicket.isDeleted) {
          await moveTicketToTrashInFirestore(workspaceId, ticket.id, actorCode);
        }
        return { autoValidated: false };
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleAdminMonitoringPendingInFirestore(
  workspaceId: string,
  ticketId: string,
  actorCode: string,
  pending: boolean,
  pendingNote: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticketId), {
      adminSectionMonitoringPending: pending,
      adminSectionPendingNote: pending ? pendingNote.trim().slice(0, 500) : '',
      actorCode,
      updatedAt: serverTimestamp(),
    });
    void recordTicketAuditLog(workspaceId, ticketId, actorCode, {
      action: 'admin_pending_toggled',
      actorRole: 'engineering',
      actorName: 'Admin ENG',
      summary: pending
        ? 'Monitoring section ditandai Pending oleh Admin ENG'
        : 'Status Pending monitoring section dibuka kembali',
      detail: pending ? pendingNote.trim().slice(0, 350) : 'Kembali mengikuti progres section aktif',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updatePicSectionTaskInFirestore(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  ticket: Ticket,
  sectionId: EngSectionId,
  payload: {
    status: SectionTaskStatus;
    picName: string;
    picUserId?: string;
    note: string;
    pendingReason: string;
    evidencePhotoDataUrl: string | null;
    keepExistingEvidence: boolean;
  }
): Promise<{
  newEvidencePhotoId: string | null;
  nextState: SectionTaskState;
  autoValidated: boolean;
}> {
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  const ticketRef = doc(db, 'workspaces', workspaceId, 'tickets', ticket.id);
  const prevState = ticket.sectionStates?.[sectionId] || createEmptySectionState(ticket.reportedAtMs);
  const now = Date.now();

  let evidencePhotoId = payload.keepExistingEvidence ? prevState.evidencePhotoId : '';
  let hasEvidence = payload.keepExistingEvidence && Boolean(prevState.evidencePhotoId);
  let newEvidencePhotoId: string | null = null;

  if (payload.evidencePhotoDataUrl) {
    evidencePhotoId = await uploadPhotoDoc(
      workspaceId,
      sessionId,
      actorCode,
      ticket.id,
      'evidence',
      payload.evidencePhotoDataUrl
    );
    hasEvidence = true;
    newEvidencePhotoId = evidencePhotoId;
  }

  const canonicalPic = (formatCanonicalMpName(payload.picName) || payload.picName.trim()).slice(0, 80);
  const nextState: SectionTaskState = {
    status: payload.status,
    picName: canonicalPic,
    ...(payload.picUserId ? { picUserId: payload.picUserId } : {}),
    ...(prevState.assignedPicName ? { assignedPicName: prevState.assignedPicName } : {}),
    ...(prevState.assignedPicUserId ? { assignedPicUserId: prevState.assignedPicUserId } : {}),
    note: payload.note.trim().slice(0, 1500),
    pendingReason: payload.status === 'pending' ? payload.pendingReason.trim().slice(0, 500) : '',
    hasEvidence,
    evidencePhotoId,
    updatedAtMs: now,
    closedAtMs: payload.status === 'close' ? prevState.closedAtMs || now : null,
  };

  const nextAttachmentCount = Math.min(
    200,
    (ticket.attachmentCount || 0) + (newEvidencePhotoId ? 1 : 0)
  );

  // Merge updated section state to determine whether ALL affected sections are now closed
  const mergedStates: Partial<Record<EngSectionId, SectionTaskState>> = {
    ...sanitizeSectionStatesMap(ticket.affectedSections || [], ticket.sectionStates, now),
    [sectionId]: nextState,
  };
  const allClosed = areAllAffectedSectionsClosed(ticket.affectedSections || [], mergedStates);
  const shouldAutoValidate = allClosed && ticket.status !== 'solved' && !ticket.isDeleted;

  try {
    if (shouldAutoValidate) {
      const compiled = buildAutoValidationFromSectionRemarks(
        ticket.affectedSections || [],
        mergedStates,
        canonicalPic
      );
      const messageId = generateEntityId('MSG');
      const nextMessageCount = Math.min(500, (ticket.messageCount || 1) + 1);
      const nextSolveCount = Math.min(100, (ticket.solveCount || 0) + 1);

      const batch = writeBatch(db);
      batch.update(
        ticketRef,
        new FieldPath('sectionStates', sectionId),
        nextState,
        'status',
        'solved',
        'engPic',
        compiled.engPic,
        'engSolution',
        compiled.engSolution,
        'hasEngPhoto',
        Boolean(compiled.evidencePhotoId),
        'engPhotoId',
        compiled.evidencePhotoId,
        'validatedAt',
        serverTimestamp(),
        'validatedAtMs',
        now,
        'prodReceivedAtMs',
        null,
        'lastSenderRole',
        'engineering',
        'lastSenderName',
        compiled.engPic,
        'lastMessagePreview',
        makePreview(compiled.engSolution),
        'lastMessageAtMs',
        now,
        'messageCount',
        nextMessageCount,
        'solveCount',
        nextSolveCount,
        'attachmentCount',
        nextAttachmentCount,
        'unreadForProd',
        true,
        'unreadForEng',
        false,
        'actorCode',
        actorCode,
        'updatedAt',
        serverTimestamp()
      );
      batch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticket.id, 'messages', messageId), {
        id: messageId,
        workspaceId,
        ticketId: ticket.id,
        senderRole: 'engineering',
        senderName: compiled.engPic,
        body: compiled.engSolution,
        kind: 'solution',
        hasPhoto: Boolean(compiled.evidencePhotoId),
        photoId: compiled.evidencePhotoId,
        sentAtMs: now,
        actorCode,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      const secLabel = getEngSectionLabel(sectionId);
      const prevStatusLabel = getSectionTaskStatusLabel(prevState.status);
      const nextStatusLabel = getSectionTaskStatusLabel(nextState.status);
      const detailParts: string[] = [];
      if (nextState.note) detailParts.push(`Remarks: ${nextState.note}`);
      if (nextState.pendingReason) detailParts.push(`Kendala: ${nextState.pendingReason}`);
      void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
        action: 'pic_section_updated',
        actorRole: 'pic_eng',
        actorName: canonicalPic || `PIC ${secLabel}`,
        summary: `${secLabel}: ${prevStatusLabel} → ${nextStatusLabel}`,
        detail: detailParts.join(' · '),
        occurredAtMs: now,
      });
      void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
        action: 'ticket_auto_validated',
        actorRole: 'pic_eng',
        actorName: compiled.engPic,
        summary: 'Auto-validasi terkirim ke Customer (semua section Close)',
        detail: compiled.engSolution.slice(0, 350),
        occurredAtMs: now + 1,
      });
      return { newEvidencePhotoId, nextState, autoValidated: true };
    }

    await updateDoc(
      ticketRef,
      new FieldPath('sectionStates', sectionId),
      nextState,
      'attachmentCount',
      nextAttachmentCount,
      'actorCode',
      actorCode,
      'updatedAt',
      serverTimestamp()
    );
    const secLabel = getEngSectionLabel(sectionId);
    const prevStatusLabel = getSectionTaskStatusLabel(prevState.status);
    const nextStatusLabel = getSectionTaskStatusLabel(nextState.status);
    const detailParts: string[] = [];
    if (nextState.note) detailParts.push(`Remarks: ${nextState.note}`);
    if (nextState.pendingReason) detailParts.push(`Kendala: ${nextState.pendingReason}`);
    void recordTicketAuditLog(workspaceId, ticket.id, actorCode, {
      action: 'pic_section_updated',
      actorRole: 'pic_eng',
      actorName: canonicalPic || `PIC ${secLabel}`,
      summary: `${secLabel}: ${prevStatusLabel} → ${nextStatusLabel}`,
      detail: detailParts.join(' · '),
      occurredAtMs: now,
    });
    return { newEvidencePhotoId, nextState, autoValidated: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function moveTicketToTrashInFirestore(
  workspaceId: string,
  ticketId: string,
  actorCode: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticketId), {
      isDeleted: true,
      deletedAtMs: Date.now(),
      actorCode,
      updatedAt: serverTimestamp(),
    });
    void recordTicketAuditLog(workspaceId, ticketId, actorCode, {
      action: 'ticket_trashed',
      actorRole: 'engineering',
      actorName: 'Admin ENG',
      summary: 'Tiket dipindahkan ke Sampah',
      detail: '',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function restoreTicketFromTrashInFirestore(
  workspaceId: string,
  ticketId: string,
  actorCode: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticketId), {
      isDeleted: false,
      deletedAtMs: null,
      actorCode,
      updatedAt: serverTimestamp(),
    });
    void recordTicketAuditLog(workspaceId, ticketId, actorCode, {
      action: 'ticket_restored',
      actorRole: 'engineering',
      actorName: 'Admin ENG',
      summary: 'Tiket dipulihkan dari Sampah',
      detail: '',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTicketInFirestore(
  workspaceId: string,
  ticketId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/tickets/${ticketId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'tickets', ticketId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function emptyTrashInFirestore(
  workspaceId: string,
  ticketIds: string[]
): Promise<number> {
  const targets = ticketIds.slice(0, 100);
  if (targets.length === 0) return 0;
  const path = `workspaces/${workspaceId}/tickets`;
  try {
    const batch = writeBatch(db);
    for (const id of targets) {
      batch.delete(doc(db, 'workspaces', workspaceId, 'tickets', id));
    }
    await batch.commit();
    return targets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function restoreDeletedTicketInFirestore(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  ticket: Ticket
): Promise<void> {
  const path = `workspaces/${workspaceId}/tickets/${ticket.id}`;
  const ticketRef = doc(db, 'workspaces', workspaceId, 'tickets', ticket.id);
  let engCode = actorCode;
  let prodCode = actorCode;
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (wsSnap.exists()) {
      const wsData = wsSnap.data();
      if (typeof wsData.engCode === 'string' && wsData.engCode) engCode = wsData.engCode;
      if (typeof wsData.prodCode === 'string' && wsData.prodCode) prodCode = wsData.prodCode;
    }
  } catch {
    // fallback to actorCode
  }

  const targetStatus = ticket.status;
  const cleanTags = ticket.tags.length > 0 ? ticket.tags.slice(0, 10) : [FALLBACK_TAG];

  try {
    await setDoc(ticketRef, {
      id: ticket.id,
      workspaceId,
      prodDept: isValidProdDept(ticket.prodDept) ? ticket.prodDept : 'HA',
      assyNo: ticket.assyNo.slice(0, 60),
      cctNo: ticket.cctNo.slice(0, 60),
      wpNo: ticket.wpNo.slice(0, 40),
      priority: ticket.priority,
      prodPic: ticket.prodPic.slice(0, 80),
      rawText: ticket.rawText.slice(0, 2000),
      hasProdPhoto: ticket.hasProdPhoto,
      prodPhotoId: ticket.prodPhotoId,
      status: 'pending',
      tags: cleanTags,
      revisionNote: '',
      revisionReply: ticket.revisionReply.slice(0, 1500),
      revisionRequestedBy: '',
      revisionRequestedAt: null,
      engPic: '',
      engSolution: '',
      hasEngPhoto: false,
      engPhotoId: '',
      reportedAtMs: ticket.reportedAtMs || Date.now(),
      engViewedAtMs: null,
      validatedAtMs: null,
      validatedAt: null,
      prodReceivedAtMs: null,
      lastSenderRole: 'produksi',
      lastSenderName: ticket.prodPic.slice(0, 80),
      lastMessagePreview: makePreview(ticket.rawText),
      lastMessageAtMs: ticket.reportedAtMs || Date.now(),
      messageCount: Math.max(1, Math.min(500, ticket.messageCount || 1)),
      solveCount: 0,
      attachmentCount: Math.max(0, Math.min(200, ticket.attachmentCount || 0)),
      unreadForProd: false,
      unreadForEng: targetStatus === 'pending' ? ticket.unreadForEng : true,
      isDeleted: false,
      deletedAtMs: null,
      affectedSections: (ticket.affectedSections || []).slice(0, 10),
      sectionStates: sanitizeSectionStatesMap(
        (ticket.affectedSections || []).slice(0, 10),
        ticket.sectionStates,
        ticket.affectedSectionsUpdatedAtMs || ticket.reportedAtMs || Date.now()
      ),
      affectedSectionsUpdatedAtMs: ticket.affectedSectionsUpdatedAtMs || null,
      affectedSectionsBy: (ticket.affectedSectionsBy || '').slice(0, 80),
      adminSectionMonitoringPending: Boolean(ticket.adminSectionMonitoringPending),
      adminSectionPendingNote: (ticket.adminSectionPendingNote || '').slice(0, 500),
      actorCode: prodCode,
      createdByUid: sessionId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (targetStatus === 'need_info' && ticket.revisionNote.trim()) {
      await updateDoc(ticketRef, {
        status: 'need_info',
        revisionNote: ticket.revisionNote.slice(0, 1000),
        revisionRequestedBy: (ticket.revisionRequestedBy || 'Engineering').slice(0, 80),
        revisionRequestedAt: serverTimestamp(),
        lastSenderRole: ticket.lastSenderRole,
        lastSenderName: ticket.lastSenderName.slice(0, 80),
        lastMessagePreview: ticket.lastMessagePreview.slice(0, 260),
        lastMessageAtMs: ticket.lastMessageAtMs || Date.now(),
        messageCount: Math.max(1, Math.min(500, ticket.messageCount || 1)),
        attachmentCount: Math.max(0, Math.min(200, ticket.attachmentCount || 0)),
        unreadForProd: ticket.unreadForProd,
        unreadForEng: ticket.unreadForEng,
        actorCode: engCode,
        updatedAt: serverTimestamp(),
      });
    } else if (targetStatus === 'solved' && ticket.engPic.trim() && ticket.engSolution.trim()) {
      await updateDoc(ticketRef, {
        status: 'solved',
        engPic: ticket.engPic.slice(0, 80),
        engSolution: ticket.engSolution.slice(0, 3000),
        tags: cleanTags,
        hasEngPhoto: ticket.hasEngPhoto,
        engPhotoId: ticket.engPhotoId,
        validatedAt: serverTimestamp(),
        prodReceivedAtMs: null,
        lastSenderRole: ticket.lastSenderRole,
        lastSenderName: ticket.lastSenderName.slice(0, 80),
        lastMessagePreview: ticket.lastMessagePreview.slice(0, 260),
        lastMessageAtMs: ticket.lastMessageAtMs || Date.now(),
        messageCount: Math.max(1, Math.min(500, ticket.messageCount || 1)),
        solveCount: Math.max(1, Math.min(100, ticket.solveCount || 1)),
        attachmentCount: Math.max(0, Math.min(200, ticket.attachmentCount || 0)),
        unreadForProd: ticket.prodReceivedAtMs ? false : ticket.unreadForProd,
        unreadForEng: false,
        actorCode: engCode,
        updatedAt: serverTimestamp(),
      });
      if (ticket.prodReceivedAtMs) {
        await updateDoc(ticketRef, {
          unreadForProd: false,
          prodReceivedAtMs: ticket.prodReceivedAtMs,
          actorCode: prodCode,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadSampleTicketsInFirestore(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  workspaceProdCode?: string,
  workspaceEngCode?: string
): Promise<number> {
  const now = Date.now();
  let prodCode = workspaceProdCode || '';
  let engCode = workspaceEngCode || '';
  const validCustomerCodes = new Set<string>();
  if (prodCode) validCustomerCodes.add(prodCode);

  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (wsSnap.exists()) {
      const wsData = wsSnap.data();
      if (typeof wsData.prodCode === 'string' && wsData.prodCode) {
        prodCode = wsData.prodCode;
        validCustomerCodes.add(wsData.prodCode);
      }
      for (const key of ['prodCodePP', 'prodCodeHA', 'prodCodeVCFP', 'prodCodeProto', 'prodCodeHEDOM'] as const) {
        const val = wsData[key];
        if (typeof val === 'string' && val) {
          validCustomerCodes.add(val);
        }
      }
      if (typeof wsData.engCode === 'string' && wsData.engCode) {
        engCode = wsData.engCode;
      }
    }
  } catch {
    // fallback to passed workspace codes
  }
  prodCode = prodCode || Array.from(validCustomerCodes)[0] || actorCode;
  engCode = engCode || actorCode;

  interface SampleSeed {
    assyNo: string;
    cctNo: string;
    wpNo: string;
    priority: TicketPriority;
    prodDept: ProdDept;
    prodPic: string;
    rawText: string;
    tags: string[];
    status: TicketStatus;
    reportedAgoMin: number;
    revisionNote?: string;
    revisionRequestedBy?: string;
    revisionAgoMin?: number;
    engPic?: string;
    engSolution?: string;
    validatedAgoMin?: number;
    unreadForProd: boolean;
    unreadForEng: boolean;
    prodReceived?: boolean;
    affectedSections?: EngSectionId[];
    affectedSectionsBy?: string;
    adminSectionMonitoringPending?: boolean;
    adminSectionPendingNote?: string;
    sectionOverrides?: Partial<
      Record<
        EngSectionId,
        {
          status: SectionTaskStatus;
          picName: string;
          note: string;
          pendingReason?: string;
        }
      >
    >;
  }

  const seeds: SampleSeed[] = [
    {
      prodDept: 'HA',
      assyNo: '82111-0K240',
      cctNo: 'CCT-102B',
      wpNo: 'WP-04',
      priority: 'critical',
      prodPic: 'Rina (Line A)',
      rawText:
        'Posisi taping cabang bergeser 15mm dari titik standar dan dimensi sub-assy kependekan sekitar 10mm.',
      tags: ['ASSEMBLING: Salah dimensi', 'ASSEMBLING: Salah tape'],
      status: 'pending',
      reportedAgoMin: 25,
      unreadForProd: false,
      unreadForEng: true,
      affectedSections: [],
    },
    {
      prodDept: 'HA',
      assyNo: '82121-0K510',
      cctNo: 'CCT-208D',
      wpNo: 'WP-07',
      priority: 'high',
      prodPic: 'Dedi Kurniawan',
      rawText:
        'Arah terminal pin nomor 6 tidak sesuai pada housing konektor 12-pin dan warna connector berbeda dengan drawing jig.',
      tags: ['Housing: Salah arah terminal', 'Housing: Perbedaan dengan drawing jig'],
      status: 'pending',
      reportedAgoMin: 55,
      unreadForProd: false,
      unreadForEng: true,
      affectedSections: ['HousingDrawing', 'Part List', 'JobStationACC'],
      affectedSectionsBy: 'Ir. Hendra (PE)',
    },
    {
      prodDept: 'VCFP',
      assyNo: '82132-0D410',
      cctNo: 'CCT-019C',
      wpNo: 'WP-02',
      priority: 'normal',
      prodPic: 'Sari Wulandari',
      rawText:
        'Posisi NP/BARCODE pada cabang C3 miring 5mm dari titik jig dan marker kurang jelas pada drawing visual.',
      tags: ['DRAWING VISUAL: Perbedaan posisi NP/BARCODE', 'DRAWING VISUAL: Salah marker'],
      status: 'pending',
      reportedAgoMin: 110,
      unreadForProd: false,
      unreadForEng: true,
      affectedSections: ['DrawingVisual', 'JigDrawing', 'WOS'],
      affectedSectionsBy: 'Fajar (PE)',
      sectionOverrides: {
        DrawingVisual: {
          status: 'close',
          picName: 'Dimas',
          note: 'Revisi toleransi posisi label pada DrawingVisual Rev. B telah diterbitkan.',
        },
      },
    },
    {
      prodDept: 'PP',
      assyNo: '82141-0K910',
      cctNo: 'CCT-311A',
      wpNo: 'WP-09',
      priority: 'critical',
      prodPic: 'Agus Pratama',
      rawText:
        'Titik joint splice utama bergeser dan hasil crimping std CHC/CHI terminal terlalu longgar pada batch kabel baru.',
      tags: ['PREPARATION: Salah initial joint', 'PREPARATION: Salah std CHC/CHI'],
      status: 'need_info',
      reportedAgoMin: 150,
      revisionRequestedBy: 'Ir. Hendra (PE)',
      revisionNote:
        'Mohon lampirkan foto pengukuran diameter luar kabel + kode lot terminal yang terpasang pada batch ini.',
      revisionAgoMin: 40,
      unreadForProd: true,
      unreadForEng: false,
      affectedSections: ['JointDrawing', 'WOS', 'JobStationACC'],
      affectedSectionsBy: 'Ir. Hendra (PE)',
      sectionOverrides: {
        JointDrawing: {
          status: 'pending',
          picName: 'Raka',
          note: 'Menunggu konfirmasi diameter kabel aktual dari sample lot baru.',
          pendingReason: 'Menunggu foto pengukuran diameter luar kabel dari Customer.',
        },
        WOS: {
          status: 'close',
          picName: 'Sinta',
          note: 'Checksheet torsi & tarik splice di WOS telah ditambahkan langkah verifikasi ganda.',
        },
      },
    },
    {
      prodDept: 'PP',
      assyNo: '82165-0L120',
      cctNo: 'CCT-074B',
      wpNo: 'WP-05',
      priority: 'high',
      prodPic: 'Rina (Line A)',
      rawText:
        'Warna isolasi kabel ground berbeda dengan part list dan ukuran size wire tidak sesuai spek.',
      tags: ['PREPARATION: Salah color', 'PREPARATION: Salah size'],
      status: 'need_info',
      reportedAgoMin: 210,
      revisionRequestedBy: 'Nadia (QE)',
      revisionNote:
        'Tolong foto label roll material dari supplier serta konfirmasi apakah masalah terjadi pada 1 roll saja atau semua palet.',
      revisionAgoMin: 75,
      unreadForProd: true,
      unreadForEng: false,
      affectedSections: ['Part List', 'WOS'],
      affectedSectionsBy: 'Nadia (QE)',
      adminSectionMonitoringPending: true,
      adminSectionPendingNote: 'Ditahan Admin ENG sambil menunggu hasil lab incoming material dari supplier.',
    },
    {
      prodDept: 'VCFP',
      assyNo: '82151-0D880',
      cctNo: 'CCT-049A',
      wpNo: 'WP-12',
      priority: 'high',
      prodPic: 'Budi Santoso',
      rawText:
        'Retainer & dummy plug pada konektor cabang utama kurang 1 point dibanding standar JSAcc.',
      tags: ['JSAcc: Lebih/kurang Retainer & Dummy Plug', 'JSAcc: Kurang point'],
      status: 'solved',
      reportedAgoMin: 240,
      engPic: 'Ir. Hendra (PE)',
      engSolution:
        'Sesuai ECN #402 revisi terbaru, posisi retainer & dummy plug 90980-11249 sudah diperbarui pada lembar JSAcc & JobStationFin.',
      validatedAgoMin: 90,
      unreadForProd: true,
      unreadForEng: false,
      affectedSections: ['Part List', 'WOS', 'HousingDrawing', 'JobStationFin'],
      affectedSectionsBy: 'Ir. Hendra (PE)',
      sectionOverrides: {
        'Part List': {
          status: 'close',
          picName: 'Bayu',
          note: 'BOM part retainer & dummy plug updated sesuai ECN #402.',
        },
        WOS: {
          status: 'close',
          picName: 'Sinta',
          note: 'WOS station 2 sudah disesuaikan part number terbaru.',
        },
        HousingDrawing: {
          status: 'close',
          picName: 'Arif',
          note: 'HousingDrawing cavity 3 dikonfirmasi kompatibel dengan retainer baru.',
        },
        JobStationFin: {
          status: 'open',
          picName: '',
          note: '',
        },
      },
    },
    {
      prodDept: 'HA',
      assyNo: '82177-0K305',
      cctNo: 'CCT-155E',
      wpNo: 'WP-03',
      priority: 'normal',
      prodPic: 'Dedi Kurniawan',
      rawText:
        'Arah branch/trunk terbalik dibanding papan jig dan perbedaan dengan drawing visual.',
      tags: ['ASSEMBLING: Salah arah branch/trunk', 'ASSEMBLING: Perbedaan dengan drawing visual'],
      status: 'solved',
      reportedAgoMin: 360,
      engPic: 'Fajar (PE)',
      engSolution:
        'Holder clip pada jig station 4 sudah diputar ulang dan dikunci pin stopper. Operator dapat langsung lanjut running sesuai drawing rev. C.',
      validatedAgoMin: 200,
      unreadForProd: false,
      unreadForEng: false,
      prodReceived: true,
      affectedSections: ['JigDrawing', 'DrawingVisual', 'WOS'],
      affectedSectionsBy: 'Fajar (PE)',
      sectionOverrides: {
        JigDrawing: {
          status: 'close',
          picName: 'Galih',
          note: 'Pin stopper baru ditambahkan di JigDrawing rev. C.',
        },
        DrawingVisual: {
          status: 'close',
          picName: 'Dimas',
          note: 'Foto orientasi clip terbaru ditempel pada DrawingVisual.',
        },
        WOS: {
          status: 'close',
          picName: 'Sinta',
          note: 'Urutan pemasangan clamp di WOS station 4 sudah diperbarui.',
        },
      },
    },
    {
      prodDept: 'VCFP',
      assyNo: '82190-0K770',
      cctNo: 'CCT-402F',
      wpNo: 'WP-14',
      priority: 'critical',
      prodPic: 'Agus Pratama',
      rawText:
        'Pemakaian tape pada area final kurang detail dan foto acuan JSFin belum menampilkan urutan lilitan terbaru.',
      tags: ['JSFin: Salah Pemakaian Tape', 'JSFin: Kurang penambahan Detail'],
      status: 'solved',
      reportedAgoMin: 480,
      engPic: 'Ir. Hendra (PE)',
      engSolution:
        'Detail pemakaian tape dan foto step-by-step telah ditambahkan pada lembar JSFin & JointDrawing rev. D.',
      validatedAgoMin: 300,
      unreadForProd: true,
      unreadForEng: false,
      affectedSections: ['JointDrawing', 'JobStationFin'],
      affectedSectionsBy: 'Ir. Hendra (PE)',
      sectionOverrides: {
        JointDrawing: {
          status: 'close',
          picName: 'Raka',
          note: 'Detail area splice & taping diperjelas pada JointDrawing.',
        },
        JobStationFin: {
          status: 'close',
          picName: 'Yusuf',
          note: 'Foto detail pemakaian tape baru sudah aktif pada JobStationFin.',
        },
      },
    },
  ];

  const ticketActorCode = validCustomerCodes.has(actorCode) ? actorCode : prodCode;
  let lastTicketPath = `workspaces/${workspaceId}/tickets`;

  try {
    // Commit ticket creation in 'pending' state + initial report message first,
    // then transition 'need_info' / 'solved' tickets via authorized updates so every
    // rule invariant holds across strict create guards.
    for (const seed of seeds) {
      const ticketId = generateEntityId('NG');
      const ticketRef = doc(db, 'workspaces', workspaceId, 'tickets', ticketId);
      lastTicketPath = `workspaces/${workspaceId}/tickets/${ticketId}`;
      const reportedAtMs = now - seed.reportedAgoMin * 60 * 1000;
      const revisionRequestedAtMs =
        seed.status === 'need_info' && seed.revisionAgoMin
          ? now - seed.revisionAgoMin * 60 * 1000
          : null;
      const validatedAtMs =
        seed.status === 'solved' && seed.validatedAgoMin
          ? now - seed.validatedAgoMin * 60 * 1000
          : null;

      const lastSenderRole: ThreadParticipantRole =
        seed.status === 'solved' || seed.status === 'need_info' ? 'engineering' : 'produksi';
      const lastSenderName =
        lastSenderRole === 'engineering'
          ? seed.engPic || seed.revisionRequestedBy || 'Engineering'
          : seed.prodPic;
      const lastText =
        seed.status === 'solved'
          ? seed.engSolution || seed.rawText
          : seed.status === 'need_info'
            ? seed.revisionNote || seed.rawText
            : seed.rawText;
      const lastMessageAtMs = validatedAtMs || revisionRequestedAtMs || reportedAtMs;
      const engViewedAtMs =
        seed.status === 'pending' && (!seed.affectedSections || seed.affectedSections.length === 0)
          ? null
          : Math.max(
              reportedAtMs + 5 * 60 * 1000,
              (revisionRequestedAtMs || validatedAtMs || reportedAtMs + 10 * 60 * 1000) - 5 * 60 * 1000
            );
      const prodReceivedAtMs =
        seed.status === 'solved' && seed.prodReceived && validatedAtMs
          ? validatedAtMs + 10 * 60 * 1000
          : null;
      const isPendingSeed = seed.status === 'pending';
      const assignedSections = (seed.affectedSections || []).slice(0, 10);
      const affectedSectionsUpdatedAtMs =
        assignedSections.length > 0 ? reportedAtMs + 8 * 60 * 1000 : null;
      const sectionStates: Partial<Record<EngSectionId, SectionTaskState>> = {};
      for (const sec of assignedSections) {
        const override = seed.sectionOverrides?.[sec];
        if (override) {
          sectionStates[sec] = {
            status: override.status,
            picName: override.picName,
            note: override.note,
            pendingReason: override.status === 'pending' ? override.pendingReason || override.note : '',
            hasEvidence: false,
            evidencePhotoId: '',
            updatedAtMs: (affectedSectionsUpdatedAtMs || reportedAtMs) + 5 * 60 * 1000,
            closedAtMs:
              override.status === 'close'
                ? (affectedSectionsUpdatedAtMs || reportedAtMs) + 12 * 60 * 1000
                : null,
          };
        } else {
          sectionStates[sec] = createEmptySectionState(affectedSectionsUpdatedAtMs || reportedAtMs);
        }
      }

      const createBatch = writeBatch(db);
      createBatch.set(ticketRef, {
        id: ticketId,
        workspaceId,
        prodDept: seed.prodDept,
        assyNo: seed.assyNo,
        cctNo: seed.cctNo,
        wpNo: seed.wpNo,
        priority: seed.priority,
        prodPic: seed.prodPic,
        rawText: seed.rawText,
        hasProdPhoto: false,
        prodPhotoId: '',
        status: 'pending',
        tags: seed.tags,
        revisionNote: '',
        revisionReply: '',
        revisionRequestedBy: '',
        revisionRequestedAt: null,
        engPic: '',
        engSolution: '',
        hasEngPhoto: false,
        engPhotoId: '',
        reportedAtMs,
        engViewedAtMs: null,
        validatedAtMs: null,
        validatedAt: null,
        prodReceivedAtMs: null,
        lastSenderRole: 'produksi',
        lastSenderName: seed.prodPic,
        lastMessagePreview: makePreview(seed.rawText),
        lastMessageAtMs: reportedAtMs,
        messageCount: 1,
        solveCount: 0,
        attachmentCount: 0,
        unreadForProd: false,
        unreadForEng: isPendingSeed ? seed.unreadForEng : true,
        isDeleted: false,
        deletedAtMs: null,
        affectedSections: assignedSections,
        sectionStates,
        affectedSectionsUpdatedAtMs: null,
        affectedSectionsBy: assignedSections.length > 0 ? seed.affectedSectionsBy || '' : '',
        adminSectionMonitoringPending: Boolean(seed.adminSectionMonitoringPending),
        adminSectionPendingNote: seed.adminSectionPendingNote || '',
        actorCode: ticketActorCode,
        createdByUid: sessionId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const reportMsgId = generateEntityId('MSG');
      createBatch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticketId, 'messages', reportMsgId), {
        id: reportMsgId,
        workspaceId,
        ticketId,
        senderRole: 'produksi',
        senderName: seed.prodPic,
        body: seed.rawText,
        kind: 'report',
        hasPhoto: false,
        photoId: '',
        sentAtMs: reportedAtMs,
        actorCode: prodCode,
        createdAt: serverTimestamp(),
      });

      await createBatch.commit();

      if (seed.status === 'need_info' && seed.revisionNote) {
        const revBatch = writeBatch(db);
        const revMsgId = generateEntityId('MSG');
        revBatch.update(ticketRef, {
          status: 'need_info',
          revisionNote: seed.revisionNote,
          revisionRequestedBy: seed.revisionRequestedBy || 'Engineering',
          revisionRequestedAt: serverTimestamp(),
          lastSenderRole,
          lastSenderName,
          lastMessagePreview: makePreview(lastText),
          lastMessageAtMs,
          messageCount: 2,
          attachmentCount: 0,
          unreadForProd: seed.unreadForProd,
          unreadForEng: seed.unreadForEng,
          actorCode: engCode,
          updatedAt: serverTimestamp(),
        });
        revBatch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticketId, 'messages', revMsgId), {
          id: revMsgId,
          workspaceId,
          ticketId,
          senderRole: 'engineering',
          senderName: seed.revisionRequestedBy || 'Engineering',
          body: seed.revisionNote,
          kind: 'need_info',
          hasPhoto: false,
          photoId: '',
          sentAtMs: revisionRequestedAtMs || reportedAtMs + 1000,
          actorCode: engCode,
          createdAt: serverTimestamp(),
        });
        await revBatch.commit();
      } else if (seed.status === 'solved' && seed.engSolution) {
        const solBatch = writeBatch(db);
        const solMsgId = generateEntityId('MSG');
        solBatch.update(ticketRef, {
          status: 'solved',
          engPic: seed.engPic || 'Engineering',
          engSolution: seed.engSolution,
          tags: seed.tags,
          hasEngPhoto: false,
          engPhotoId: '',
          validatedAt: serverTimestamp(),
          prodReceivedAtMs: null,
          lastSenderRole,
          lastSenderName,
          lastMessagePreview: makePreview(lastText),
          lastMessageAtMs,
          messageCount: 2,
          solveCount: 1,
          attachmentCount: 0,
          unreadForProd: !prodReceivedAtMs,
          unreadForEng: false,
          actorCode: engCode,
          updatedAt: serverTimestamp(),
        });
        solBatch.set(doc(db, 'workspaces', workspaceId, 'tickets', ticketId, 'messages', solMsgId), {
          id: solMsgId,
          workspaceId,
          ticketId,
          senderRole: 'engineering',
          senderName: seed.engPic || 'Engineering',
          body: seed.engSolution,
          kind: 'solution',
          hasPhoto: false,
          photoId: '',
          sentAtMs: validatedAtMs || reportedAtMs + 1000,
          actorCode: engCode,
          createdAt: serverTimestamp(),
        });
        await solBatch.commit();

        if (prodReceivedAtMs) {
          await updateDoc(ticketRef, {
            unreadForProd: false,
            prodReceivedAtMs,
            actorCode: prodCode,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    return seeds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, lastTicketPath);
  }
}

const SAMPLE_TICKET_KEYS = new Set([
  '82111-0K240|CCT-102B',
  '82121-0K510|CCT-208D',
  '82132-0D410|CCT-019C',
  '82141-0K910|CCT-311A',
  '82165-0L120|CCT-074B',
  '82151-0D880|CCT-049A',
  '82177-0K305|CCT-155E',
  '82190-0K770|CCT-402F',
]);

export function isSampleTicket(ticket: Pick<Ticket, 'assyNo' | 'cctNo'>): boolean {
  const key = `${ticket.assyNo.trim().toUpperCase()}|${ticket.cctNo.trim().toUpperCase()}`;
  return SAMPLE_TICKET_KEYS.has(key);
}

export async function deleteSampleTicketsInFirestore(
  workspaceId: string,
  actorCode: string,
  sampleTickets: Ticket[]
): Promise<number> {
  if (sampleTickets.length === 0) return 0;
  const path = `workspaces/${workspaceId}/tickets`;
  try {
    const now = Date.now();
    // Satisfy firestore.rules delete guard: solved tickets must first be marked isDeleted=true
    const solvedActive = sampleTickets.filter((t) => !t.isDeleted && t.status === 'solved');
    for (let i = 0; i < solvedActive.length; i += 20) {
      const chunk = solvedActive.slice(i, i + 20);
      const trashBatch = writeBatch(db);
      for (const t of chunk) {
        trashBatch.update(doc(db, 'workspaces', workspaceId, 'tickets', t.id), {
          isDeleted: true,
          deletedAtMs: now,
          actorCode,
          updatedAt: serverTimestamp(),
        });
      }
      await trashBatch.commit();
    }

    for (let i = 0; i < sampleTickets.length; i += 20) {
      const chunk = sampleTickets.slice(i, i + 20);
      const deleteBatch = writeBatch(db);
      for (const t of chunk) {
        deleteBatch.delete(doc(db, 'workspaces', workspaceId, 'tickets', t.id));
      }
      await deleteBatch.commit();
    }

    return sampleTickets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importBackupTicketsToFirestore(
  workspaceId: string,
  sessionId: string,
  actorCode: string,
  records: BackupTicketRecord[]
): Promise<number> {
  let importedCount = 0;
  let engCode = actorCode;
  let prodCode = actorCode;
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (wsSnap.exists()) {
      const wsData = wsSnap.data();
      if (typeof wsData.engCode === 'string' && wsData.engCode) engCode = wsData.engCode;
      if (typeof wsData.prodCode === 'string' && wsData.prodCode) prodCode = wsData.prodCode;
    }
  } catch {
    // fallback to actorCode
  }

  for (const item of records.slice(0, 100)) {
    const assyNo = String(item.assyNo || '').trim().slice(0, 60);
    const cctNo = String(item.cctNo || '').trim().slice(0, 60);
    const prodPic = String(item.prodPic || '').trim().slice(0, 80);
    const rawText = String(item.rawText || '').trim().slice(0, 2000);
    if (!assyNo || !cctNo || !prodPic || !rawText) continue;

    const ticketId = sanitizeId(item.id, 'NG');
    let prodPhotoId = '';
    let engPhotoId = '';

    if (item.prodPhoto && typeof item.prodPhoto === 'string' && item.prodPhoto.length <= 255000) {
      prodPhotoId = await uploadPhotoDoc(
        workspaceId,
        sessionId,
        actorCode,
        ticketId,
        'prod',
        item.prodPhoto
      );
    }
    if (item.engPhoto && typeof item.engPhoto === 'string' && item.engPhoto.length <= 255000) {
      engPhotoId = await uploadPhotoDoc(
        workspaceId,
        sessionId,
        actorCode,
        ticketId,
        'eng',
        item.engPhoto
      );
    }

    const engPic = String(item.engPic || '').trim().slice(0, 80);
    const engSolution = String(item.engSolution || '').trim().slice(0, 3000);
    const revisionNote = String(item.revisionNote || '').trim().slice(0, 1000);
    const revisionReply = String(item.revisionReply || '').trim().slice(0, 1500);
    const status: TicketStatus =
      item.status === 'solved' && engPic && engSolution
        ? 'solved'
        : item.status === 'need_info' && revisionNote
          ? 'need_info'
          : 'pending';

    const priority: TicketPriority =
      item.priority === 'critical' || item.priority === 'high' ? item.priority : 'normal';

    const reportedAtMs =
      typeof item.reportedAtMs === 'number' && item.reportedAtMs > 0
        ? item.reportedAtMs
        : item.createdAt
          ? new Date(item.createdAt).getTime() || Date.now()
          : Date.now();

    const validatedAtMs =
      status === 'solved'
        ? typeof item.validatedAtMs === 'number' && item.validatedAtMs > 0
          ? item.validatedAtMs
          : item.validatedAt
            ? new Date(item.validatedAt).getTime() || Date.now()
            : Date.now()
        : null;

    const cleanDept = isValidProdDept(item.prodDept) ? item.prodDept : 'HA';
    const tags =
      Array.isArray(item.tags) && item.tags.length > 0
        ? item.tags.slice(0, 10).map((t) => String(t).trim().slice(0, 60)).filter(Boolean)
        : extractTagsFromText(rawText, cleanDept);

    const lastSenderRole: ThreadParticipantRole =
      status === 'solved' || status === 'need_info' ? 'engineering' : 'produksi';
    const lastSenderName =
      lastSenderRole === 'engineering'
        ? engPic || String(item.revisionRequestedBy || 'Engineering')
        : prodPic;
    const lastPreview = makePreview(
      status === 'solved' ? engSolution : status === 'need_info' ? revisionNote : revisionReply || rawText
    );
    const lastMessageAtMs = validatedAtMs || reportedAtMs;
    const importedSections: EngSectionId[] = Array.isArray(item.affectedSections)
      ? Array.from(new Set(item.affectedSections.filter(isValidEngSectionId))).slice(0, 10)
      : [];
    const importedSectionStates: Partial<Record<EngSectionId, SectionTaskState>> = {};
    for (const sec of importedSections) {
      const rawSec = item.sectionStates?.[sec];
      importedSectionStates[sec] = rawSec
        ? {
            status:
              rawSec.status === 'close' || rawSec.status === 'pending' ? rawSec.status : 'open',
            picName: String(rawSec.picName || '').slice(0, 80),
            note: String(rawSec.note || '').slice(0, 1500),
            pendingReason: String(rawSec.pendingReason || '').slice(0, 500),
            hasEvidence: false,
            evidencePhotoId: '',
            updatedAtMs: rawSec.updatedAtMs || reportedAtMs,
            closedAtMs: rawSec.closedAtMs || null,
          }
        : createEmptySectionState(reportedAtMs);
    }

    const ticketRef = doc(db, 'workspaces', workspaceId, 'tickets', ticketId);
    try {
      await setDoc(ticketRef, {
        id: ticketId,
        workspaceId,
        prodDept: isValidProdDept(item.prodDept) ? item.prodDept : 'HA',
        assyNo,
        cctNo,
        wpNo: String(item.wpNo || '').trim().slice(0, 40),
        priority,
        prodPic,
        rawText,
        hasProdPhoto: Boolean(prodPhotoId),
        prodPhotoId,
        status: 'pending',
        tags: tags.length > 0 ? tags : [FALLBACK_TAG],
        revisionNote: '',
        revisionReply,
        revisionRequestedBy: '',
        revisionRequestedAt: null,
        engPic: '',
        engSolution: '',
        hasEngPhoto: false,
        engPhotoId: '',
        reportedAtMs,
        engViewedAtMs: null,
        validatedAtMs: null,
        validatedAt: null,
        prodReceivedAtMs: null,
        lastSenderRole: 'produksi',
        lastSenderName: prodPic.slice(0, 80),
        lastMessagePreview: makePreview(revisionReply || rawText),
        lastMessageAtMs: reportedAtMs,
        messageCount: 1,
        solveCount: 0,
        attachmentCount: prodPhotoId ? 1 : 0,
        unreadForProd: false,
        unreadForEng: true,
        isDeleted: false,
        deletedAtMs: null,
        affectedSections: importedSections,
        sectionStates: importedSectionStates,
        affectedSectionsUpdatedAtMs: importedSections.length > 0 ? reportedAtMs : null,
        affectedSectionsBy: '',
        adminSectionMonitoringPending: Boolean(item.adminSectionMonitoringPending),
        adminSectionPendingNote: String(item.adminSectionPendingNote || '').slice(0, 500),
        actorCode: prodCode,
        createdByUid: sessionId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (status === 'need_info' && revisionNote) {
        await updateDoc(ticketRef, {
          status: 'need_info',
          revisionNote,
          revisionRequestedBy: String(item.revisionRequestedBy || 'Engineering').trim().slice(0, 80),
          revisionRequestedAt: serverTimestamp(),
          lastSenderRole,
          lastSenderName: lastSenderName.slice(0, 80),
          lastMessagePreview: lastPreview,
          lastMessageAtMs,
          messageCount: 2,
          attachmentCount: (prodPhotoId ? 1 : 0) + (engPhotoId ? 1 : 0),
          unreadForProd: true,
          unreadForEng: false,
          actorCode: engCode,
          updatedAt: serverTimestamp(),
        });
      } else if (status === 'solved' && engPic && engSolution) {
        await updateDoc(ticketRef, {
          status: 'solved',
          engPic,
          engSolution,
          tags: tags.length > 0 ? tags : [FALLBACK_TAG],
          hasEngPhoto: Boolean(engPhotoId),
          engPhotoId,
          validatedAt: serverTimestamp(),
          prodReceivedAtMs: null,
          lastSenderRole,
          lastSenderName: lastSenderName.slice(0, 80),
          lastMessagePreview: lastPreview,
          lastMessageAtMs,
          messageCount: 2,
          solveCount: 1,
          attachmentCount: (prodPhotoId ? 1 : 0) + (engPhotoId ? 1 : 0),
          unreadForProd: true,
          unreadForEng: false,
          actorCode: engCode,
          updatedAt: serverTimestamp(),
        });
      }

      importedCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `workspaces/${workspaceId}/tickets/${ticketId}`);
    }
  }

  return importedCount;
}

export interface HistorySearchParams {
  searchQuery: string;
  priority?: 'all' | TicketPriority;
  tag?: string;
  prodDept?: 'all' | ProdDept;
  scope?: 'archive' | 'all_solved';
  liveBoardIds?: string[];
}

export interface HistorySearchResult {
  items: Ticket[];
  fetchedFromServer: number;
  skippedInLiveBoard: number;
  queryMode: 'targeted' | 'scoped';
}

function isMissingIndexError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('failed-precondition') || msg.toLowerCase().includes('requires an index');
}

export async function searchHistoryTicketsInFirestore(
  workspaceId: string,
  role: Role,
  params: HistorySearchParams
): Promise<HistorySearchResult> {
  const path = `workspaces/${workspaceId}/tickets`;
  const ticketsRef = collection(db, 'workspaces', workspaceId, 'tickets');
  const trimmed = params.searchQuery.trim();
  const priority = params.priority || 'all';
  const tag = params.tag || 'ALL';
  const scope = params.scope || 'archive';
  const liveSet = new Set(params.liveBoardIds || []);

  if (!trimmed && priority === 'all' && tag === 'ALL') {
    return {
      items: [],
      fetchedFromServer: 0,
      skippedInLiveBoard: 0,
      queryMode: 'targeted',
    };
  }

  const runSafeQuery = async (qRef: Query<DocumentData>): Promise<Ticket[] | null> => {
    try {
      const snap = await getDocs(qRef);
      return snap.docs.map((d) => mapTicketDoc(d.data()));
    } catch (err) {
      if (isMissingIndexError(err)) {
        return null;
      }
      handleFirestoreError(err, OperationType.LIST, path);
    }
  };

  let fetchedPool: Ticket[] = [];
  let queryMode: 'targeted' | 'scoped' = 'scoped';

  // 1. Try selective server-side equality queries first when search is an Assy/CCT code, tag, or priority
  const isSingleCodeToken = Boolean(trimmed) && !/\s/.test(trimmed) && trimmed.length >= 3;
  if (isSingleCodeToken) {
    const upperToken = trimmed.toUpperCase();
    const [assyMatches, cctMatches] = await Promise.all([
      runSafeQuery(
        query(
          ticketsRef,
          where('workspaceId', '==', workspaceId),
          where('assyNo', '==', upperToken),
          limit(50)
        )
      ),
      runSafeQuery(
        query(
          ticketsRef,
          where('workspaceId', '==', workspaceId),
          where('cctNo', '==', upperToken),
          limit(50)
        )
      ),
    ]);

    const mergedExact = new Map<string, Ticket>();
    (assyMatches || []).forEach((t) => mergedExact.set(t.id, t));
    (cctMatches || []).forEach((t) => mergedExact.set(t.id, t));
    if (mergedExact.size > 0) {
      fetchedPool = Array.from(mergedExact.values());
      queryMode = 'targeted';
    }
  }

  // 2. If not found via exact Assy/CCT, run targeted tag / priority / solved server query
  if (fetchedPool.length === 0) {
    let targetedAttempt: Ticket[] | null = null;
    if (tag !== 'ALL') {
      targetedAttempt = await runSafeQuery(
        query(
          ticketsRef,
          where('workspaceId', '==', workspaceId),
          where('tags', 'array-contains', tag),
          limit(80)
        )
      );
      if (targetedAttempt !== null) queryMode = 'targeted';
    } else if (priority !== 'all') {
      targetedAttempt = await runSafeQuery(
        query(
          ticketsRef,
          where('workspaceId', '==', workspaceId),
          where('priority', '==', priority),
          limit(80)
        )
      );
      if (targetedAttempt !== null) queryMode = 'targeted';
    } else {
      targetedAttempt = await runSafeQuery(
        query(
          ticketsRef,
          where('workspaceId', '==', workspaceId),
          where('status', '==', 'solved'),
          limit(150)
        )
      );
      if (targetedAttempt !== null) queryMode = 'scoped';
    }

    if (targetedAttempt !== null) {
      fetchedPool = targetedAttempt;
    } else {
      // Fallback guaranteed to use the single-field workspaceId index
      const fallbackDocs = await runSafeQuery(
        query(ticketsRef, where('workspaceId', '==', workspaceId), limit(250))
      );
      fetchedPool = fallbackDocs || [];
      queryMode = 'scoped';
    }
  }

  // 3. Determine solved / history eligibility and apply smart client-side filter
  const eligible = fetchedPool
    .filter((t) => {
      if (t.isDeleted) return false;
      if (t.status !== 'solved') return false;
      if (params.prodDept && params.prodDept !== 'all' && t.prodDept !== params.prodDept) {
        return false;
      }
      if (role === 'engineering' && !t.prodReceivedAtMs) return false;
      return true;
    })
    .sort((a, b) => {
      const bTime =
        role === 'engineering'
          ? b.prodReceivedAtMs || b.validatedAtMs || b.lastMessageAtMs
          : b.validatedAtMs || b.lastMessageAtMs;
      const aTime =
        role === 'engineering'
          ? a.prodReceivedAtMs || a.validatedAtMs || a.lastMessageAtMs
          : a.validatedAtMs || a.lastMessageAtMs;
      return bTime - aTime;
    });

  const matchingAll = eligible.filter((t) => {
    if (priority !== 'all' && t.priority !== priority) return false;
    if (tag !== 'ALL') {
      const list = t.tags.length > 0 ? t.tags : [FALLBACK_TAG];
      if (!list.includes(tag)) return false;
    }
    return matchesSmartQuery(t, trimmed);
  });

  if (scope === 'all_solved') {
    return {
      items: matchingAll,
      fetchedFromServer: fetchedPool.length,
      skippedInLiveBoard: 0,
      queryMode,
    };
  }

  // Archive scope: exclude the 33 newest items already shown in the live column
  const archiveItems = matchingAll.filter((t) => !liveSet.has(t.id));
  const skippedInLiveBoard = matchingAll.length - archiveItems.length;

  return {
    items: archiveItems,
    fetchedFromServer: fetchedPool.length,
    skippedInLiveBoard,
    queryMode,
  };
}

