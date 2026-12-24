import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryConstraint,
  QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  broadcastCrossTab,
  CACHE_TTL,
  dedupeInFlight,
  getInFlightPromise,
  invalidateWorkspaceProjectCaches,
  readCachedValue,
  readIdbCache,
  removeCachedValue,
  writeCachedValue,
  writeIdbCache,
} from './firestoreQuotaCache';
import {
  BeiCredential,
  BeiLicenseRecord,
  BeiRole,
  BeiSession,
  BeiWorkspace,
  BreakdownInput,
  ENG_PROD_SECTIONS,
  EngProdSectionId,
  EngProdSectionsMap,
  LicenseSlotKey,
  NpdProjectInput,
  PlantCode,
  ProjectPhoto,
  ProjectRecord,
  ProjectStatus,
  RequestType,
  WorkspaceAccountNames,
} from '../types/bei';
import {
  allEngProdSectionsClosed,
  buildAccountNamesWithDefaults,
  createInitialSectionsMap,
  DEFAULT_ACCOUNT_NAMES,
  DEFAULT_PINS,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  formatCanonicalLicenseName,
  generateBeiPin,
  getSlotKeyFromRole,
  isSampleProject,
  LICENSE_SLOT_META,
  normalizeCustomerName,
  normalizePicName,
  ROLE_META,
  SAMPLE_ID_PREFIX,
  todayIso,
} from '../utils/bei';

const WORKSPACE_COLLECTION = 'bei_workspaces';
const CREDENTIAL_COLLECTION = 'bei_credentials';

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}-${Date.now()}-${rand}`;
}

const SECTION_TO_DB_KEY: Record<EngProdSectionId, string> = {
  'Joint Drawing': 'joint_drawing',
  'Housing Drawing': 'housing_drawing',
  'Layout Jig': 'layout_jig',
  'J/S Acc': 'js_acc',
  'Drawing Visual': 'drawing_visual',
  'J/S Finishing': 'js_finishing',
};

export function serializeSectionsForDb(
  sections: EngProdSectionsMap
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  ENG_PROD_SECTIONS.forEach((sec) => {
    const entry = sections[sec];
    out[SECTION_TO_DB_KEY[sec]] = {
      status: entry?.status === 'close' ? 'close' : 'open',
      remarks: typeof entry?.remarks === 'string' ? entry.remarks : '',
      photoIds: Array.isArray(entry?.photoIds) ? entry.photoIds.slice(0, 5) : [],
      closedBy: typeof entry?.closedBy === 'string' ? entry.closedBy : '',
      closedAtMs: typeof entry?.closedAtMs === 'number' ? entry.closedAtMs : null,
      updatedAtMs: typeof entry?.updatedAtMs === 'number' ? entry.updatedAtMs : null,
      startPlanDate:
        typeof entry?.startPlanDate === 'string' ? entry.startPlanDate.trim().slice(0, 40) : '',
    };
  });
  return out;
}

export function normalizeSectionsMap(raw: unknown): EngProdSectionsMap {
  const base = createInitialSectionsMap();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Record<string, Record<string, unknown>>;
  ENG_PROD_SECTIONS.forEach((sec) => {
    const entry = record[SECTION_TO_DB_KEY[sec]] ?? record[sec];
    if (entry && typeof entry === 'object') {
      base[sec] = {
        status: entry.status === 'close' ? 'close' : 'open',
        remarks: typeof entry.remarks === 'string' ? entry.remarks : '',
        photoIds: Array.isArray(entry.photoIds)
          ? entry.photoIds.filter((id): id is string => typeof id === 'string').slice(0, 5)
          : [],
        closedBy: typeof entry.closedBy === 'string' ? entry.closedBy : '',
        closedAtMs: typeof entry.closedAtMs === 'number' ? entry.closedAtMs : null,
        updatedAtMs: typeof entry.updatedAtMs === 'number' ? entry.updatedAtMs : null,
        startPlanDate:
          typeof entry.startPlanDate === 'string' ? entry.startPlanDate.trim().slice(0, 40) : '',
      };
    }
  });
  return base;
}

function mapDocToProject(id: string, data: Record<string, unknown>): ProjectRecord {
  return {
    id,
    workspaceId: String(data.workspaceId || DEFAULT_WORKSPACE_ID),
    no: typeof data.no === 'number' ? data.no : 0,
    plant: data.plant === 'HE-DOM' ? 'HE-DOM' : 'HE-EXP',
    oldAssy: String(data.oldAssy || ''),
    newAssy: String(data.newAssy || ''),
    model: String(data.model || ''),
    customer: String(data.customer || ''),
    cct: typeof data.cct === 'number' ? data.cct : 0,
    pic: String(data.pic || ''),
    volume: String(data.volume || ''),
    requestType: data.requestType === 'RFQ' ? 'RFQ' : 'RFP',
    changeType:
      data.changeType === 'Modif' ? 'Modif' : data.changeType === '-' ? '-' : 'New',
    rfqNo: String(data.rfqNo || ''),
    dwgReceived: String(data.dwgReceived || ''),
    orderDate: String(data.orderDate || ''),
    etdBei: String(data.etdBei || ''),
    etaBee: String(data.etaBee || ''),
    totalPo: typeof data.totalPo === 'number' ? data.totalPo : 0,
    status:
      data.status === 'close' ||
      data.status === 'sent_to_mkt' ||
      data.status === 'close_breakdown' ||
      data.status === 'in_progress'
        ? data.status
        : 'open',
    engProdSections: normalizeSectionsMap(data.engProdSections),
    bdStartPlan: String(data.bdStartPlan || ''),
    bdStartAct: String(data.bdStartAct || ''),
    bdFinishPlan: String(data.bdFinishPlan || ''),
    bdFinishAct: String(data.bdFinishAct || ''),
    engComment: String(data.engComment || ''),
    beeComment: String(data.beeComment || ''),
    breakdownClosedBy: String(data.breakdownClosedBy || ''),
    breakdownClosedAtMs:
      typeof data.breakdownClosedAtMs === 'number' ? data.breakdownClosedAtMs : null,
    sentToMktDate: String(data.sentToMktDate || ''),
    sentToMktAtMs: typeof data.sentToMktAtMs === 'number' ? data.sentToMktAtMs : null,
    mktClosedBy: String(data.mktClosedBy || ''),
    mktComment: String(data.mktComment || ''),
    actorCode: String(data.actorCode || ''),
    createdByUid: String(data.createdByUid || ''),
    reportedAtMs: typeof data.reportedAtMs === 'number' ? data.reportedAtMs : Date.now(),
    isDeleted: Boolean(data.isDeleted),
    deletedAtMs: typeof data.deletedAtMs === 'number' ? data.deletedAtMs : null,
  };
}

function mapDocToWorkspace(id: string, d: Record<string, unknown>): BeiWorkspace {
  const rawNames =
    d.accountNames && typeof d.accountNames === 'object'
      ? (d.accountNames as Partial<Record<LicenseSlotKey, string>>)
      : null;

  return {
    id,
    name: String(d.name || DEFAULT_WORKSPACE_NAME),
    managerCode: String(d.managerCode || DEFAULT_PINS.managerCode),
    adminCode: String(d.adminCode || DEFAULT_PINS.adminCode),
    npdCode: String(d.npdCode || DEFAULT_PINS.npdCode),
    engBreakdownCode: String(d.engBreakdownCode || DEFAULT_PINS.engBreakdownCode),
    engMarketingCode: String(d.engMarketingCode || DEFAULT_PINS.engMarketingCode),
    prodJointDrawingCode: String(
      d.prodJointDrawingCode || DEFAULT_PINS.prodJointDrawingCode
    ),
    prodHousingDrawingCode: String(
      d.prodHousingDrawingCode || DEFAULT_PINS.prodHousingDrawingCode
    ),
    prodLayoutJigCode: String(d.prodLayoutJigCode || DEFAULT_PINS.prodLayoutJigCode),
    prodJsAccCode: String(d.prodJsAccCode || DEFAULT_PINS.prodJsAccCode),
    prodDrawingVisualCode: String(
      d.prodDrawingVisualCode || DEFAULT_PINS.prodDrawingVisualCode
    ),
    prodJsFinishingCode: String(
      d.prodJsFinishingCode || DEFAULT_PINS.prodJsFinishingCode
    ),
    accountNames: buildAccountNamesWithDefaults(rawNames),
    updatedByCode: typeof d.updatedByCode === 'string' ? d.updatedByCode : undefined,
    nextNo: typeof d.nextNo === 'number' ? d.nextNo : 1,
  };
}

let bootstrapPromise: Promise<void> | null = null;

/**
 * Ensures the default EPROD workspace and all 11 license PIN credentials exist.
 * Also performs a safe one-time migration for legacy workspaces where 111111 was NPD
 * and managerCode / adminCode / accountNames did not exist yet.
 */
export async function ensureBeiWorkspaceExists(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    const wsRef = doc(db, WORKSPACE_COLLECTION, DEFAULT_WORKSPACE_ID);
    try {
      const snap = await getDoc(wsRef);

      if (!snap.exists()) {
        const batch = writeBatch(db);
        const accountNames: WorkspaceAccountNames = { ...DEFAULT_ACCOUNT_NAMES };
        const workspaceData: Omit<BeiWorkspace, 'createdAt' | 'updatedAt'> & {
          createdAt: unknown;
          updatedAt: unknown;
        } = {
          id: DEFAULT_WORKSPACE_ID,
          name: DEFAULT_WORKSPACE_NAME,
          managerCode: DEFAULT_PINS.managerCode,
          adminCode: DEFAULT_PINS.adminCode,
          npdCode: DEFAULT_PINS.npdCode,
          engBreakdownCode: DEFAULT_PINS.engBreakdownCode,
          engMarketingCode: DEFAULT_PINS.engMarketingCode,
          prodJointDrawingCode: DEFAULT_PINS.prodJointDrawingCode,
          prodHousingDrawingCode: DEFAULT_PINS.prodHousingDrawingCode,
          prodLayoutJigCode: DEFAULT_PINS.prodLayoutJigCode,
          prodJsAccCode: DEFAULT_PINS.prodJsAccCode,
          prodDrawingVisualCode: DEFAULT_PINS.prodDrawingVisualCode,
          prodJsFinishingCode: DEFAULT_PINS.prodJsFinishingCode,
          accountNames,
          updatedByCode: DEFAULT_PINS.adminCode,
          nextNo: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(wsRef, workspaceData);

        LICENSE_SLOT_META.forEach((slot) => {
          const licId = `lic-core-${slot.slotKey}`;
          const licRef = doc(db, WORKSPACE_COLLECTION, DEFAULT_WORKSPACE_ID, 'licenses', licId);
          batch.set(licRef, {
            id: licId,
            workspaceId: DEFAULT_WORKSPACE_ID,
            code: slot.defaultCode,
            displayName: accountNames[slot.slotKey],
            role: slot.role,
            sectionId: slot.sectionId,
            slotKey: slot.slotKey,
            active: true,
            isCore: true,
            actorCode: DEFAULT_PINS.adminCode,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const credRef = doc(db, CREDENTIAL_COLLECTION, slot.defaultCode);
          batch.set(credRef, {
            code: slot.defaultCode,
            workspaceId: DEFAULT_WORKSPACE_ID,
            role: slot.role,
            sectionId: slot.sectionId,
            slotKey: slot.slotKey,
            displayName: accountNames[slot.slotKey],
            workspaceName: DEFAULT_WORKSPACE_NAME,
            updatedByCode: DEFAULT_PINS.adminCode,
            active: true,
            licenseId: licId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });

        await batch.commit();
        return;
      }

      const d = snap.data() as Record<string, unknown>;
      const needsMigration =
        typeof d.managerCode !== 'string' ||
        typeof d.adminCode !== 'string' ||
        !d.accountNames ||
        typeof d.accountNames !== 'object';

      if (!needsMigration) return;

      const legacyNpdCode = typeof d.npdCode === 'string' ? d.npdCode : DEFAULT_PINS.npdCode;
      const nextManagerCode =
        typeof d.managerCode === 'string' && /^[0-9]{6}$/.test(d.managerCode)
          ? d.managerCode
          : DEFAULT_PINS.managerCode;
      const nextAdminCode =
        typeof d.adminCode === 'string' && /^[0-9]{6}$/.test(d.adminCode)
          ? d.adminCode
          : DEFAULT_PINS.adminCode;
      const nextNpdCode =
        legacyNpdCode === DEFAULT_PINS.managerCode ? DEFAULT_PINS.npdCode : legacyNpdCode;
      const nextNames = buildAccountNamesWithDefaults(
        d.accountNames as Partial<Record<LicenseSlotKey, string>> | undefined
      );
      const wsName = String(d.name || DEFAULT_WORKSPACE_NAME);

      const migratedCodes: Record<LicenseSlotKey, string> = {
        manager: nextManagerCode,
        admin: nextAdminCode,
        npd: nextNpdCode,
        eng_breakdown:
          typeof d.engBreakdownCode === 'string'
            ? d.engBreakdownCode
            : DEFAULT_PINS.engBreakdownCode,
        eng_marketing:
          typeof d.engMarketingCode === 'string'
            ? d.engMarketingCode
            : DEFAULT_PINS.engMarketingCode,
        prod_joint_drawing:
          typeof d.prodJointDrawingCode === 'string'
            ? d.prodJointDrawingCode
            : DEFAULT_PINS.prodJointDrawingCode,
        prod_housing_drawing:
          typeof d.prodHousingDrawingCode === 'string'
            ? d.prodHousingDrawingCode
            : DEFAULT_PINS.prodHousingDrawingCode,
        prod_layout_jig:
          typeof d.prodLayoutJigCode === 'string'
            ? d.prodLayoutJigCode
            : DEFAULT_PINS.prodLayoutJigCode,
        prod_js_acc:
          typeof d.prodJsAccCode === 'string' ? d.prodJsAccCode : DEFAULT_PINS.prodJsAccCode,
        prod_drawing_visual:
          typeof d.prodDrawingVisualCode === 'string'
            ? d.prodDrawingVisualCode
            : DEFAULT_PINS.prodDrawingVisualCode,
        prod_js_finishing:
          typeof d.prodJsFinishingCode === 'string'
            ? d.prodJsFinishingCode
            : DEFAULT_PINS.prodJsFinishingCode,
      };

      const existingSnaps = await Promise.all(
        LICENSE_SLOT_META.map((slot) =>
          getDoc(doc(db, CREDENTIAL_COLLECTION, migratedCodes[slot.slotKey]))
        )
      );

      const batch = writeBatch(db);
      batch.update(wsRef, {
        name: wsName,
        managerCode: migratedCodes.manager,
        adminCode: migratedCodes.admin,
        npdCode: migratedCodes.npd,
        engBreakdownCode: migratedCodes.eng_breakdown,
        engMarketingCode: migratedCodes.eng_marketing,
        prodJointDrawingCode: migratedCodes.prod_joint_drawing,
        prodHousingDrawingCode: migratedCodes.prod_housing_drawing,
        prodLayoutJigCode: migratedCodes.prod_layout_jig,
        prodJsAccCode: migratedCodes.prod_js_acc,
        prodDrawingVisualCode: migratedCodes.prod_drawing_visual,
        prodJsFinishingCode: migratedCodes.prod_js_finishing,
        accountNames: nextNames,
        updatedByCode: migratedCodes.admin,
        updatedAt: serverTimestamp(),
      });

      LICENSE_SLOT_META.forEach((slot, idx) => {
        const code = migratedCodes[slot.slotKey];
        const credRef = doc(db, CREDENTIAL_COLLECTION, code);
        const existingSnap = existingSnaps[idx];
        const payload = {
          code,
          workspaceId: DEFAULT_WORKSPACE_ID,
          role: slot.role,
          sectionId: slot.sectionId,
          slotKey: slot.slotKey,
          displayName: nextNames[slot.slotKey],
          workspaceName: wsName,
          updatedByCode: migratedCodes.admin,
          updatedAt: serverTimestamp(),
        };
        if (existingSnap.exists()) {
          batch.update(credRef, {
            ...payload,
            createdAt: existingSnap.data().createdAt || serverTimestamp(),
          });
        } else {
          batch.set(credRef, {
            ...payload,
            createdAt: serverTimestamp(),
          });
        }
      });

      await batch.commit();
    } catch (err) {
      // Allow retry if initial offline/transient failure occurred
      bootstrapPromise = null;
      handleFirestoreError(err, OperationType.WRITE, `${WORKSPACE_COLLECTION}/${DEFAULT_WORKSPACE_ID}`);
    }
  })();
  return bootstrapPromise;
}

function mapDocToCredential(d: Record<string, unknown>): BeiCredential {
  const role = d.role as BeiRole;
  const sectionId = (d.sectionId || '') as EngProdSectionId | '';
  const slotKey =
    typeof d.slotKey === 'string' && d.slotKey
      ? (d.slotKey as LicenseSlotKey)
      : '';
  const fallbackName = slotKey ? DEFAULT_ACCOUNT_NAMES[slotKey] : ROLE_META[role]?.shortLabel || 'PIC';
  const displayName =
    typeof d.displayName === 'string' && d.displayName.trim()
      ? d.displayName.trim()
      : fallbackName;

  return {
    code: String(d.code),
    workspaceId: String(d.workspaceId),
    role,
    sectionId,
    slotKey,
    displayName,
    workspaceName: String(d.workspaceName || DEFAULT_WORKSPACE_NAME),
    active: d.active !== false,
    licenseId: typeof d.licenseId === 'string' ? d.licenseId : undefined,
  };
}

export async function authenticateBeiCode(rawCode: string): Promise<BeiCredential | null> {
  const code = rawCode.trim();
  if (!/^[0-9]{6}$/.test(code)) return null;

  await ensureBeiWorkspaceExists();
  const path = `${CREDENTIAL_COLLECTION}/${code}`;
  try {
    const snap = await getDoc(doc(db, CREDENTIAL_COLLECTION, code));
    if (!snap.exists()) {
      removeCachedValue(`cred:${code}`);
      return null;
    }
    const cred = mapDocToCredential(snap.data() as Record<string, unknown>);
    writeCachedValue(`cred:${code}`, cred, CACHE_TTL.CREDENTIAL_MS, {
      workspaceId: cred.workspaceId,
    });
    return cred;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * Quota-safe credential verification with 5-minute persistent cache across F5 refreshes.
 * Avoids attaching an extra permanent Firestore realtime listener for every non-admin user.
 */
export async function verifyBeiCredentialCached(
  rawCode: string,
  options: { forceRefresh?: boolean } = {}
): Promise<BeiCredential | null> {
  const code = rawCode.trim();
  if (!/^[0-9]{6}$/.test(code)) return null;

  const cacheKey = `cred:${code}`;
  if (!options.forceRefresh) {
    const cached = readCachedValue<BeiCredential>(cacheKey);
    if (cached && !cached.expired) {
      return cached.value;
    }
  }

  return dedupeInFlight(`verifyCred:${code}`, async () => {
    const path = `${CREDENTIAL_COLLECTION}/${code}`;
    try {
      const snap = await getDoc(doc(db, CREDENTIAL_COLLECTION, code));
      if (!snap.exists()) {
        removeCachedValue(cacheKey);
        return null;
      }
      const cred = mapDocToCredential(snap.data() as Record<string, unknown>);
      writeCachedValue(cacheKey, cred, CACHE_TTL.CREDENTIAL_MS, {
        workspaceId: cred.workspaceId,
      });
      return cred;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  });
}

export function subscribeBeiCredential(
  code: string,
  onChange: (cred: BeiCredential | null) => void,
  onError?: (err: Error) => void
): () => void {
  const credRef = doc(db, CREDENTIAL_COLLECTION, code);
  return onSnapshot(
    credRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onChange(null);
        return;
      }
      onChange(mapDocToCredential(snapshot.data() as Record<string, unknown>));
    },
    (err) => {
      console.error('subscribeBeiCredential error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export function subscribeBeiWorkspace(
  workspaceId: string,
  onData: (workspace: BeiWorkspace) => void,
  onError?: (err: Error) => void
): () => void {
  const wsRef = doc(db, WORKSPACE_COLLECTION, workspaceId);
  return onSnapshot(
    wsRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      onData(mapDocToWorkspace(snapshot.id, snapshot.data() as Record<string, unknown>));
    },
    (err) => {
      console.error('subscribeBeiWorkspace error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export interface CredentialSlotUpdateInput {
  slotKey: LicenseSlotKey;
  code: string;
  displayName: string;
}

/**
 * Updates workspace license PINs and/or holder display names atomically across
 * `/bei_workspaces/{workspaceId}` and `/bei_credentials/{code}`.
 */
export async function updateWorkspaceCredentials(
  session: BeiSession,
  updates: CredentialSlotUpdateInput[]
): Promise<{ workspace: BeiWorkspace; nextAdminCode: string }> {
  if (session.role !== 'admin') {
    throw new Error('Hanya akun Admin yang dapat mengelola kredensial dan nama lisensi.');
  }

  const wsRef = doc(db, WORKSPACE_COLLECTION, session.workspaceId);
  const wsPath = `${WORKSPACE_COLLECTION}/${session.workspaceId}`;

  try {
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      throw new Error('Workspace tidak ditemukan.');
    }

    const currentWs = mapDocToWorkspace(
      wsSnap.id,
      wsSnap.data() as Record<string, unknown>
    );

    const bySlot = new Map<LicenseSlotKey, { code: string; displayName: string }>();
    updates.forEach((item) => {
      bySlot.set(item.slotKey, {
        code: item.code.trim(),
        displayName: item.displayName.trim().slice(0, 80),
      });
    });

    const nextCodes: Record<LicenseSlotKey, string> = {} as Record<LicenseSlotKey, string>;
    const nextNames: WorkspaceAccountNames = { ...currentWs.accountNames };
    const oldCodeBySlot: Record<LicenseSlotKey, string> = {} as Record<LicenseSlotKey, string>;

    for (const meta of LICENSE_SLOT_META) {
      const prevCode = currentWs[meta.codeField] || meta.defaultCode;
      oldCodeBySlot[meta.slotKey] = prevCode;
      const edited = bySlot.get(meta.slotKey);
      const code = edited ? edited.code : prevCode;
      const name = edited ? edited.displayName : currentWs.accountNames[meta.slotKey];

      if (!/^[0-9]{6}$/.test(code)) {
        throw new Error(`PIN untuk "${meta.title}" harus tepat 6 digit angka.`);
      }
      if (!name || name.length < 1) {
        throw new Error(`Nama PIC/Pemegang untuk "${meta.title}" tidak boleh kosong.`);
      }

      nextCodes[meta.slotKey] = code;
      nextNames[meta.slotKey] = name;
    }

    // Ensure all 11 PINs are unique
    const seenPins = new Map<string, string>();
    for (const meta of LICENSE_SLOT_META) {
      const code = nextCodes[meta.slotKey];
      const existingOwner = seenPins.get(code);
      if (existingOwner) {
        throw new Error(
          `PIN ${code} duplikat antara "${existingOwner}" dan "${meta.title}". Setiap lisensi harus memiliki PIN 6 digit yang unik.`
        );
      }
      seenPins.set(code, meta.title);
    }

    // Detect cross-slot PIN reuse (which would collide with immutable role on existing cred doc)
    for (const meta of LICENSE_SLOT_META) {
      const newCode = nextCodes[meta.slotKey];
      const oldCode = oldCodeBySlot[meta.slotKey];
      if (newCode === oldCode) continue;
      const conflictSlot = LICENSE_SLOT_META.find(
        (other) => other.slotKey !== meta.slotKey && oldCodeBySlot[other.slotKey] === newCode
      );
      if (conflictSlot) {
        throw new Error(
          `PIN ${newCode} saat ini masih dipakai oleh "${conflictSlot.title}". Ubah PIN "${conflictSlot.title}" ke kode lain terlebih dahulu sebelum memakainya di "${meta.title}".`
        );
      }
    }

    // Verify no newly assigned code collides with any foreign credential doc
    const changedSlots = LICENSE_SLOT_META.filter(
      (meta) => nextCodes[meta.slotKey] !== oldCodeBySlot[meta.slotKey]
    );
    const collisionChecks = await Promise.all(
      changedSlots.map(async (meta) => {
        const snap = await getDoc(doc(db, CREDENTIAL_COLLECTION, nextCodes[meta.slotKey]));
        return { meta, exists: snap.exists() };
      })
    );
    const externalCollision = collisionChecks.find((c) => c.exists);
    if (externalCollision) {
      throw new Error(
        `PIN ${nextCodes[externalCollision.meta.slotKey]} sudah terdaftar di sistem. Gunakan PIN 6 digit lain.`
      );
    }

    const batch = writeBatch(db);
    batch.update(wsRef, {
      managerCode: nextCodes.manager,
      adminCode: nextCodes.admin,
      npdCode: nextCodes.npd,
      engBreakdownCode: nextCodes.eng_breakdown,
      engMarketingCode: nextCodes.eng_marketing,
      prodJointDrawingCode: nextCodes.prod_joint_drawing,
      prodHousingDrawingCode: nextCodes.prod_housing_drawing,
      prodLayoutJigCode: nextCodes.prod_layout_jig,
      prodJsAccCode: nextCodes.prod_js_acc,
      prodDrawingVisualCode: nextCodes.prod_drawing_visual,
      prodJsFinishingCode: nextCodes.prod_js_finishing,
      accountNames: nextNames,
      updatedByCode: session.code,
      updatedAt: serverTimestamp(),
    });

    for (const meta of LICENSE_SLOT_META) {
      const oldCode = oldCodeBySlot[meta.slotKey];
      const newCode = nextCodes[meta.slotKey];
      const newName = nextNames[meta.slotKey];
      const oldName = currentWs.accountNames[meta.slotKey];

      if (oldCode !== newCode) {
        batch.delete(doc(db, CREDENTIAL_COLLECTION, oldCode));
        batch.set(doc(db, CREDENTIAL_COLLECTION, newCode), {
          code: newCode,
          workspaceId: session.workspaceId,
          role: meta.role,
          sectionId: meta.sectionId,
          slotKey: meta.slotKey,
          displayName: newName,
          workspaceName: currentWs.name,
          updatedByCode: session.code,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else if (oldName !== newName) {
        batch.update(doc(db, CREDENTIAL_COLLECTION, oldCode), {
          displayName: newName,
          updatedByCode: session.code,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    for (const meta of LICENSE_SLOT_META) {
      removeCachedValue(`cred:${oldCodeBySlot[meta.slotKey]}`);
      removeCachedValue(`cred:${nextCodes[meta.slotKey]}`);
    }

    const updatedWorkspace: BeiWorkspace = {
      ...currentWs,
      managerCode: nextCodes.manager,
      adminCode: nextCodes.admin,
      npdCode: nextCodes.npd,
      engBreakdownCode: nextCodes.eng_breakdown,
      engMarketingCode: nextCodes.eng_marketing,
      prodJointDrawingCode: nextCodes.prod_joint_drawing,
      prodHousingDrawingCode: nextCodes.prod_housing_drawing,
      prodLayoutJigCode: nextCodes.prod_layout_jig,
      prodJsAccCode: nextCodes.prod_js_acc,
      prodDrawingVisualCode: nextCodes.prod_drawing_visual,
      prodJsFinishingCode: nextCodes.prod_js_finishing,
      accountNames: nextNames,
      updatedByCode: session.code,
    };

    return {
      workspace: updatedWorkspace,
      nextAdminCode: nextCodes.admin,
    };
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, wsPath);
  }
}

function timestampToMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapDocToLicense(id: string, d: Record<string, unknown>): BeiLicenseRecord {
  const role = d.role as BeiRole;
  const sectionId = (d.sectionId || '') as EngProdSectionId | '';
  return {
    id,
    workspaceId: String(d.workspaceId || DEFAULT_WORKSPACE_ID),
    code: String(d.code || ''),
    displayName: String(d.displayName || ''),
    role,
    sectionId,
    slotKey: typeof d.slotKey === 'string' ? (d.slotKey as LicenseSlotKey | '') : '',
    active: d.active !== false,
    isCore: Boolean(d.isCore),
    actorCode: String(d.actorCode || ''),
    createdAtMs: timestampToMs(d.createdAt),
    updatedAtMs: timestampToMs(d.updatedAt),
  };
}

export function subscribeBeiLicenses(
  workspaceId: string,
  onData: (licenses: BeiLicenseRecord[]) => void,
  onError?: (err: Error) => void,
  maxItems = 200
): () => void {
  const q = query(
    collection(db, WORKSPACE_COLLECTION, workspaceId, 'licenses'),
    where('workspaceId', '==', workspaceId),
    limit(maxItems)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToLicense(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          if (a.isCore !== b.isCore) return a.isCore ? 1 : -1;
          return b.createdAtMs - a.createdAtMs;
        });
      onData(items);
    },
    (err) => {
      console.error('subscribeBeiLicenses error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

/**
 * Ensures each of the 11 core workspace credential slots has a corresponding
 * `/bei_workspaces/{wsId}/licenses/{licId}` record and `licenseId` + `active` backfilled.
 * Commits 1 slot per mini-batch (chunks of 4 in parallel) to stay well under Firestore's rule read limit.
 */
export async function ensureCoreLicensesSeeded(
  session: BeiSession,
  workspace: BeiWorkspace,
  existingLicenses: BeiLicenseRecord[]
): Promise<number> {
  if (session.role !== 'admin') return 0;

  const missingSlots = LICENSE_SLOT_META.filter((slot) => {
    const licId = `lic-core-${slot.slotKey}`;
    return !existingLicenses.some(
      (l) => l.id === licId || (l.slotKey && l.slotKey === slot.slotKey)
    );
  });

  if (missingSlots.length === 0) return 0;

  let seeded = 0;
  for (let i = 0; i < missingSlots.length; i += 4) {
    const chunk = missingSlots.slice(i, i + 4);
    await Promise.all(
      chunk.map(async (slot) => {
        const licId = `lic-core-${slot.slotKey}`;
        const code = workspace[slot.codeField] || slot.defaultCode;
        const displayName =
          workspace.accountNames[slot.slotKey]?.trim() || slot.defaultName;
        const licRef = doc(db, WORKSPACE_COLLECTION, workspace.id, 'licenses', licId);
        const credRef = doc(db, CREDENTIAL_COLLECTION, code);
        const path = `${WORKSPACE_COLLECTION}/${workspace.id}/licenses/${licId}`;

        try {
          const [licSnap, credSnap] = await Promise.all([getDoc(licRef), getDoc(credRef)]);
          if (licSnap.exists()) return;

          const batch = writeBatch(db);
          batch.set(licRef, {
            id: licId,
            workspaceId: workspace.id,
            code,
            displayName,
            role: slot.role,
            sectionId: slot.sectionId,
            slotKey: slot.slotKey,
            active: true,
            isCore: true,
            actorCode: session.code,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (credSnap.exists()) {
            batch.update(credRef, {
              displayName,
              slotKey: slot.slotKey,
              active: true,
              licenseId: licId,
              updatedByCode: session.code,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(credRef, {
              code,
              workspaceId: workspace.id,
              role: slot.role,
              sectionId: slot.sectionId,
              slotKey: slot.slotKey,
              displayName,
              workspaceName: workspace.name,
              updatedByCode: session.code,
              active: true,
              licenseId: licId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          await batch.commit();
          seeded += 1;
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, path);
        }
      })
    );
  }
  return seeded;
}

async function allocateUniqueBeiPin(excludePins: Set<string>): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = generateBeiPin();
    if (excludePins.has(candidate)) continue;
    const snap = await getDoc(doc(db, CREDENTIAL_COLLECTION, candidate));
    if (!snap.exists()) return candidate;
    excludePins.add(candidate);
  }
  throw new Error('Gagal menghasilkan PIN 6 digit unik. Silakan coba lagi.');
}

export async function createAutoLicense(
  session: BeiSession,
  workspace: BeiWorkspace,
  input: {
    displayName: string;
    role: BeiRole;
    sectionId: EngProdSectionId | '';
  },
  existingPins: Set<string>
): Promise<BeiLicenseRecord> {
  if (session.role !== 'admin') {
    throw new Error('Hanya akun Admin yang dapat membuat lisensi baru.');
  }

  const cleanName = formatCanonicalLicenseName(input.displayName);
  if (!cleanName) {
    throw new Error('Nama PIC / Pemegang Lisensi wajib diisi.');
  }

  const sectionId: EngProdSectionId | '' =
    input.role === 'eng_production' ? input.sectionId : '';
  if (input.role === 'eng_production' && !sectionId) {
    throw new Error('Pilih Section tugas untuk lisensi ENG Production.');
  }

  const licId = generateId('lic');
  const licPath = `${WORKSPACE_COLLECTION}/${workspace.id}/licenses/${licId}`;

  try {
    const code = await allocateUniqueBeiPin(new Set(existingPins));
    const batch = writeBatch(db);
    const licRef = doc(db, WORKSPACE_COLLECTION, workspace.id, 'licenses', licId);
    const credRef = doc(db, CREDENTIAL_COLLECTION, code);

    batch.set(licRef, {
      id: licId,
      workspaceId: workspace.id,
      code,
      displayName: cleanName,
      role: input.role,
      sectionId,
      slotKey: '',
      active: true,
      isCore: false,
      actorCode: session.code,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(credRef, {
      code,
      workspaceId: workspace.id,
      role: input.role,
      sectionId,
      slotKey: '',
      displayName: cleanName,
      workspaceName: workspace.name,
      updatedByCode: session.code,
      active: true,
      licenseId: licId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    const now = Date.now();
    return {
      id: licId,
      workspaceId: workspace.id,
      code,
      displayName: cleanName,
      role: input.role,
      sectionId,
      slotKey: '',
      active: true,
      isCore: false,
      actorCode: session.code,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{') && !err.message.startsWith('Firestore Error:')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, licPath);
  }
}

export async function updateBeiLicense(
  session: BeiSession,
  workspace: BeiWorkspace,
  license: BeiLicenseRecord,
  updates: {
    displayName?: string;
    role?: BeiRole;
    sectionId?: EngProdSectionId | '';
    active?: boolean;
  }
): Promise<void> {
  if (session.role !== 'admin') {
    throw new Error('Hanya akun Admin yang dapat mengubah lisensi.');
  }

  const nextName =
    updates.displayName !== undefined
      ? formatCanonicalLicenseName(updates.displayName)
      : license.displayName;
  if (!nextName) {
    throw new Error('Nama PIC / Pemegang Lisensi tidak boleh kosong.');
  }

  // Core workspace slots retain their structural role/section assignment
  const nextRole: BeiRole = license.isCore
    ? license.role
    : (updates.role ?? license.role);
  const nextSectionId: EngProdSectionId | '' =
    nextRole === 'eng_production'
      ? license.isCore
        ? license.sectionId
        : (updates.sectionId ?? license.sectionId)
      : '';
  if (nextRole === 'eng_production' && !nextSectionId) {
    throw new Error('Pilih Section tugas untuk lisensi ENG Production.');
  }

  const nextActive = updates.active !== undefined ? updates.active : license.active;
  if (license.code === session.code && !nextActive) {
    throw new Error('Tidak dapat menonaktifkan akun Admin yang sedang aktif digunakan.');
  }

  const licPath = `${WORKSPACE_COLLECTION}/${workspace.id}/licenses/${license.id}`;
  try {
    const batch = writeBatch(db);
    const licRef = doc(db, WORKSPACE_COLLECTION, workspace.id, 'licenses', license.id);
    const credRef = doc(db, CREDENTIAL_COLLECTION, license.code);

    batch.update(licRef, {
      displayName: nextName,
      role: nextRole,
      sectionId: nextSectionId,
      active: nextActive,
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });

    batch.update(credRef, {
      displayName: nextName,
      role: nextRole,
      sectionId: nextSectionId,
      active: nextActive,
      licenseId: license.id,
      updatedByCode: session.code,
      updatedAt: serverTimestamp(),
    });

    if (license.isCore && license.slotKey) {
      const wsRef = doc(db, WORKSPACE_COLLECTION, workspace.id);
      batch.update(wsRef, {
        [`accountNames.${license.slotKey}`]: nextName,
        updatedByCode: session.code,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    removeCachedValue(`cred:${license.code}`);
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{') && !err.message.startsWith('Firestore Error:')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, licPath);
  }
}

export async function regenerateBeiLicensePin(
  session: BeiSession,
  workspace: BeiWorkspace,
  license: BeiLicenseRecord,
  existingPins: Set<string>
): Promise<string> {
  if (session.role !== 'admin') {
    throw new Error('Hanya akun Admin yang dapat memperbarui PIN lisensi.');
  }

  const licPath = `${WORKSPACE_COLLECTION}/${workspace.id}/licenses/${license.id}`;
  try {
    const exclude = new Set(existingPins);
    exclude.add(license.code);
    const newCode = await allocateUniqueBeiPin(exclude);

    const batch = writeBatch(db);
    const licRef = doc(db, WORKSPACE_COLLECTION, workspace.id, 'licenses', license.id);
    const oldCredRef = doc(db, CREDENTIAL_COLLECTION, license.code);
    const newCredRef = doc(db, CREDENTIAL_COLLECTION, newCode);

    batch.update(licRef, {
      code: newCode,
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });

    batch.delete(oldCredRef);
    batch.set(newCredRef, {
      code: newCode,
      workspaceId: workspace.id,
      role: license.role,
      sectionId: license.sectionId,
      slotKey: license.slotKey || '',
      displayName: license.displayName,
      workspaceName: workspace.name,
      updatedByCode: session.code,
      active: license.active,
      licenseId: license.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (license.isCore && license.slotKey) {
      const slotMeta = LICENSE_SLOT_META.find((s) => s.slotKey === license.slotKey);
      if (slotMeta) {
        const wsRef = doc(db, WORKSPACE_COLLECTION, workspace.id);
        batch.update(wsRef, {
          [slotMeta.codeField]: newCode,
          updatedByCode: session.code,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    removeCachedValue(`cred:${license.code}`);
    removeCachedValue(`cred:${newCode}`);
    return newCode;
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{') && !err.message.startsWith('Firestore Error:')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, licPath);
  }
}

export async function deleteBeiLicense(
  session: BeiSession,
  workspace: BeiWorkspace,
  license: BeiLicenseRecord
): Promise<void> {
  if (session.role !== 'admin') {
    throw new Error('Hanya akun Admin yang dapat menghapus lisensi.');
  }
  if (license.code === session.code) {
    throw new Error('Tidak dapat menghapus akun Admin yang sedang aktif digunakan.');
  }
  if (license.isCore) {
    throw new Error('Lisensi utama sistem tidak dapat dihapus permanen. Anda dapat menonaktifkan atau mengganti PIN-nya.');
  }

  const licPath = `${WORKSPACE_COLLECTION}/${workspace.id}/licenses/${license.id}`;
  const licRef = doc(db, WORKSPACE_COLLECTION, workspace.id, 'licenses', license.id);
  const credRef = doc(db, CREDENTIAL_COLLECTION, license.code);

  try {
    // Two-step deletion per firestore.rules: active must be false before hard delete
    if (license.active) {
      const deactivateBatch = writeBatch(db);
      deactivateBatch.update(licRef, {
        active: false,
        actorCode: session.code,
        updatedAt: serverTimestamp(),
      });
      deactivateBatch.update(credRef, {
        active: false,
        licenseId: license.id,
        updatedByCode: session.code,
        updatedAt: serverTimestamp(),
      });
      await deactivateBatch.commit();
    }

    const deleteBatch = writeBatch(db);
    deleteBatch.delete(licRef);
    deleteBatch.delete(credRef);
    await deleteBatch.commit();
    removeCachedValue(`cred:${license.code}`);
  } catch (err) {
    if (err instanceof Error && !err.message.startsWith('{') && !err.message.startsWith('Firestore Error:')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, licPath);
  }
}

export const SERVER_PAGE_SIZE = 33;

export type ServerProjectSort =
  | 'newest'
  | 'no_desc'
  | 'no_asc'
  | 'status_asc'
  | 'status_desc'
  | 'deleted_desc';

export interface WorkspaceStatusCounts {
  total: number;
  open: number;
  inProgress: number;
  closeBreakdown: number;
  sentToMkt: number;
  close: number;
  rfp: number;
  rfq: number;
  deleted: number;
}

export type ProjectPageCursor = QueryDocumentSnapshot | unknown[];

export interface ServerProjectPageFilter {
  plant?: 'ALL' | PlantCode;
  requestType?: 'ALL' | RequestType;
  status?: 'ALL' | ProjectStatus;
  statusIn?: ProjectStatus[];
  isDeleted?: boolean;
  sortBy?: ServerProjectSort;
  pageSize?: number;
  cursor?: ProjectPageCursor | null;
  includeCount?: boolean;
  forceRefresh?: boolean;
}

export interface ServerProjectPageResult {
  items: ProjectRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  lastCursorValues: unknown[] | null;
  hasMore: boolean;
  totalMatching?: number;
}

interface PersistedServerPage {
  items: ProjectRecord[];
  lastCursorValues: unknown[] | null;
  hasMore: boolean;
  totalMatching?: number;
}

const ACTIVE_QUEUE_LIMIT = 250;

// Session-scoped cache used ONLY when user explicitly triggers full search or full analytics load
const workspaceFullCatalogCache = new Map<
  string,
  { items: ProjectRecord[]; fetchedAt: number }
>();

export function invalidateProjectsQueryCache(workspaceId?: string): void {
  if (workspaceId) {
    workspaceFullCatalogCache.delete(workspaceId);
  } else {
    workspaceFullCatalogCache.clear();
  }
  invalidateWorkspaceProjectCaches(workspaceId);
}

export function extractCursorValues(
  item: ProjectRecord,
  sortBy: ServerProjectSort = 'newest'
): unknown[] {
  switch (sortBy) {
    case 'no_desc':
    case 'no_asc':
      return [item.no, item.id];
    case 'status_asc':
    case 'status_desc':
      return [item.status, item.reportedAtMs, item.id];
    case 'deleted_desc':
      return [item.deletedAtMs ?? 0, item.id];
    case 'newest':
    default:
      return [item.reportedAtMs, item.id];
  }
}

function buildFilterSignature(
  filter: Omit<ServerProjectPageFilter, 'sortBy' | 'pageSize' | 'cursor' | 'includeCount' | 'forceRefresh'>
): string {
  const statusInKey = filter.statusIn && filter.statusIn.length > 0 ? filter.statusIn.join(',') : '';
  return `${filter.plant || 'ALL'}|${filter.requestType || 'ALL'}|${filter.status || 'ALL'}|${statusInKey}|${Boolean(filter.isDeleted) ? '1' : '0'}`;
}

function serializeCursorKey(
  cursor: ProjectPageCursor | null | undefined,
  sortBy: ServerProjectSort = 'newest'
): string {
  if (!cursor) return 'p1';
  if (Array.isArray(cursor)) {
    return JSON.stringify(cursor);
  }
  const d = cursor.data() as Record<string, unknown>;
  switch (sortBy) {
    case 'no_desc':
    case 'no_asc':
      return JSON.stringify([d.no ?? 0, cursor.id]);
    case 'status_asc':
    case 'status_desc':
      return JSON.stringify([d.status ?? '', d.reportedAtMs ?? 0, cursor.id]);
    case 'deleted_desc':
      return JSON.stringify([d.deletedAtMs ?? 0, cursor.id]);
    case 'newest':
    default:
      return JSON.stringify([d.reportedAtMs ?? 0, cursor.id]);
  }
}

export function getCachedActiveQueueProjects(
  workspaceId: string
): { items: ProjectRecord[]; savedAt: number; ageMs: number; withinCooldown: boolean } | null {
  const cached = readCachedValue<ProjectRecord[]>(`activeQueue:${workspaceId}`);
  if (!cached || cached.expired) return null;
  const ageMs = Math.max(0, Date.now() - cached.savedAt);
  return {
    items: cached.value,
    savedAt: cached.savedAt,
    ageMs,
    withinCooldown: ageMs < CACHE_TTL.ACTIVE_QUEUE_COOLDOWN_MS,
  };
}

export function saveCachedActiveQueueProjects(
  workspaceId: string,
  items: ProjectRecord[],
  broadcast = false
): void {
  writeCachedValue(`activeQueue:${workspaceId}`, items, CACHE_TTL.ACTIVE_QUEUE_STALE_MS, {
    workspaceId,
  });
  if (broadcast) {
    broadcastCrossTab({
      type: 'active_queue_update',
      workspaceId,
      items,
      syncedAt: Date.now(),
    });
  }
}

function buildFilterConstraints(
  workspaceId: string,
  filter: Omit<ServerProjectPageFilter, 'sortBy' | 'pageSize' | 'cursor' | 'includeCount' | 'forceRefresh'>
): QueryConstraint[] {
  const constraints: QueryConstraint[] = [
    where('workspaceId', '==', workspaceId),
    where('isDeleted', '==', Boolean(filter.isDeleted)),
  ];
  if (filter.plant && filter.plant !== 'ALL') {
    constraints.push(where('plant', '==', filter.plant));
  }
  if (filter.requestType && filter.requestType !== 'ALL') {
    constraints.push(where('requestType', '==', filter.requestType));
  }
  if (filter.status && filter.status !== 'ALL') {
    constraints.push(where('status', '==', filter.status));
  } else if (filter.statusIn && filter.statusIn.length > 0) {
    constraints.push(where('status', 'in', filter.statusIn));
  }
  return constraints;
}

function buildOrderConstraints(sortBy: ServerProjectSort = 'newest'): QueryConstraint[] {
  switch (sortBy) {
    case 'no_desc':
      return [orderBy('no', 'desc'), orderBy(documentId(), 'desc')];
    case 'no_asc':
      return [orderBy('no', 'asc'), orderBy(documentId(), 'asc')];
    case 'status_asc':
      return [orderBy('status', 'asc'), orderBy('reportedAtMs', 'desc'), orderBy(documentId(), 'desc')];
    case 'status_desc':
      return [orderBy('status', 'desc'), orderBy('reportedAtMs', 'desc'), orderBy(documentId(), 'desc')];
    case 'deleted_desc':
      return [orderBy('deletedAtMs', 'desc'), orderBy(documentId(), 'desc')];
    case 'newest':
    default:
      return [orderBy('reportedAtMs', 'desc'), orderBy(documentId(), 'desc')];
  }
}

export async function fetchWorkspaceStatusCounts(
  workspaceId: string,
  options: { forceRefresh?: boolean; activeQueueHint?: ProjectRecord[] } = {}
): Promise<WorkspaceStatusCounts> {
  const cacheKey = `counts:${workspaceId}`;
  if (!options.forceRefresh) {
    const cached = readCachedValue<WorkspaceStatusCounts>(cacheKey);
    if (cached && !cached.expired) {
      return cached.value;
    }
  }

  return dedupeInFlight(
    `counts:${workspaceId}:${options.forceRefresh ? 'f' : 'c'}`,
    async () => {
      const colRef = collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects');
      const colPath = `${WORKSPACE_COLLECTION}/${workspaceId}/projects`;

      // Reuse exact live active queue when complete (< ACTIVE_QUEUE_LIMIT) to cut 6 count queries down to 3
      const cachedQueue = !options.forceRefresh ? getCachedActiveQueueProjects(workspaceId) : null;
      let activeSource: ProjectRecord[] | null =
        options.activeQueueHint && options.activeQueueHint.length < ACTIVE_QUEUE_LIMIT
          ? options.activeQueueHint
          : cachedQueue && cachedQueue.items.length < ACTIVE_QUEUE_LIMIT
            ? cachedQueue.items
            : null;

      if (!activeSource && !options.forceRefresh) {
        const inFlightQueue = getInFlightPromise<ProjectRecord[]>(
          `activeQueue:${workspaceId}:${ACTIVE_QUEUE_LIMIT}`
        );
        if (inFlightQueue) {
          try {
            const resolvedQueue = await inFlightQueue;
            if (resolvedQueue.length < ACTIVE_QUEUE_LIMIT) {
              activeSource = resolvedQueue;
            }
          } catch {
            // fallback to full count queries
          }
        }
      }

      try {
        let open: number;
        let inProgress: number;
        let closeBreakdown: number;
        let sentToMkt: number;
        let close: number;
        let rfp: number;
        let deleted: number;

        if (activeSource) {
          open = activeSource.filter((p) => p.status === 'open').length;
          inProgress = activeSource.filter((p) => p.status === 'in_progress').length;
          closeBreakdown = activeSource.filter((p) => p.status === 'close_breakdown').length;
          sentToMkt = activeSource.filter((p) => p.status === 'sent_to_mkt').length;

          const [closeSnap, rfpSnap, deletedSnap] = await Promise.all([
            getCountFromServer(
              query(
                colRef,
                where('workspaceId', '==', workspaceId),
                where('isDeleted', '==', false),
                where('status', '==', 'close')
              )
            ),
            getCountFromServer(
              query(
                colRef,
                where('workspaceId', '==', workspaceId),
                where('isDeleted', '==', false),
                where('requestType', '==', 'RFP')
              )
            ),
            getCountFromServer(
              query(colRef, where('workspaceId', '==', workspaceId), where('isDeleted', '==', true))
            ),
          ]);
          close = closeSnap.data().count;
          rfp = rfpSnap.data().count;
          deleted = deletedSnap.data().count;
        } else {
          const [openSnap, inProgressSnap, closeBdSnap, sentToMktSnap, closeSnap, rfpSnap, deletedSnap] =
            await Promise.all([
              getCountFromServer(
                query(
                  colRef,
                  where('workspaceId', '==', workspaceId),
                  where('isDeleted', '==', false),
                  where('status', '==', 'open')
                )
              ),
              getCountFromServer(
                query(
                  colRef,
                  where('workspaceId', '==', workspaceId),
                  where('isDeleted', '==', false),
                  where('status', '==', 'in_progress')
                )
              ),
              getCountFromServer(
                query(
                  colRef,
                  where('workspaceId', '==', workspaceId),
                  where('isDeleted', '==', false),
                  where('status', '==', 'close_breakdown')
                )
              ),
              getCountFromServer(
                query(
                  colRef,
                  where('workspaceId', '==', workspaceId),
                  where('isDeleted', '==', false),
                  where('status', '==', 'sent_to_mkt')
                )
              ),
              getCountFromServer(
                query(
                  colRef,
                  where('workspaceId', '==', workspaceId),
                  where('isDeleted', '==', false),
                  where('status', '==', 'close')
                )
              ),
              getCountFromServer(
                query(
                  colRef,
                  where('workspaceId', '==', workspaceId),
                  where('isDeleted', '==', false),
                  where('requestType', '==', 'RFP')
                )
              ),
              getCountFromServer(
                query(colRef, where('workspaceId', '==', workspaceId), where('isDeleted', '==', true))
              ),
            ]);

          open = openSnap.data().count;
          inProgress = inProgressSnap.data().count;
          closeBreakdown = closeBdSnap.data().count;
          sentToMkt = sentToMktSnap.data().count;
          close = closeSnap.data().count;
          rfp = rfpSnap.data().count;
          deleted = deletedSnap.data().count;
        }

        const total = open + inProgress + closeBreakdown + sentToMkt + close;
        const rfq = Math.max(0, total - rfp);
        const result: WorkspaceStatusCounts = {
          total,
          open,
          inProgress,
          closeBreakdown,
          sentToMkt,
          close,
          rfp,
          rfq,
          deleted,
        };
        writeCachedValue(cacheKey, result, CACHE_TTL.STATUS_COUNTS_MS, { workspaceId });
        broadcastCrossTab({ type: 'counts_update', workspaceId, counts: result });
        return result;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colPath);
      }
    }
  );
}

function deriveCountFromStatusCounts(
  counts: WorkspaceStatusCounts,
  filter: Omit<ServerProjectPageFilter, 'sortBy' | 'pageSize' | 'cursor' | 'includeCount' | 'forceRefresh'>
): number | null {
  const hasPlant = Boolean(filter.plant && filter.plant !== 'ALL');
  const hasReq = Boolean(filter.requestType && filter.requestType !== 'ALL');
  const hasStatus = Boolean(filter.status && filter.status !== 'ALL');
  const hasStatusIn = Boolean(filter.statusIn && filter.statusIn.length > 0);

  if (hasPlant) return null;

  if (filter.isDeleted) {
    return !hasReq && !hasStatus && !hasStatusIn ? counts.deleted : null;
  }

  if (!hasReq && !hasStatus && !hasStatusIn) return counts.total;
  if (hasReq && !hasStatus && !hasStatusIn) {
    return filter.requestType === 'RFP' ? counts.rfp : counts.rfq;
  }
  if (!hasReq && hasStatus && !hasStatusIn) {
    switch (filter.status) {
      case 'open':
        return counts.open;
      case 'in_progress':
        return counts.inProgress;
      case 'close_breakdown':
        return counts.closeBreakdown;
      case 'sent_to_mkt':
        return counts.sentToMkt;
      case 'close':
        return counts.close;
      default:
        return null;
    }
  }
  if (!hasReq && !hasStatus && hasStatusIn && filter.statusIn) {
    let sum = 0;
    for (const st of filter.statusIn) {
      if (st === 'open') sum += counts.open;
      else if (st === 'in_progress') sum += counts.inProgress;
      else if (st === 'close_breakdown') sum += counts.closeBreakdown;
      else if (st === 'sent_to_mkt') sum += counts.sentToMkt;
      else if (st === 'close') sum += counts.close;
      else return null;
    }
    return sum;
  }
  return null;
}

export async function fetchFilteredProjectsCount(
  workspaceId: string,
  filter: Omit<ServerProjectPageFilter, 'sortBy' | 'pageSize' | 'cursor' | 'includeCount' | 'forceRefresh'> = {},
  options: { forceRefresh?: boolean } = {}
): Promise<number> {
  const sig = buildFilterSignature(filter);
  const cacheKey = `fcount:${workspaceId}:${sig}`;

  if (!options.forceRefresh) {
    // Reuse already-cached WorkspaceStatusCounts when exact filter maps 1:1 (0 reads!)
    const cachedCounts = readCachedValue<WorkspaceStatusCounts>(`counts:${workspaceId}`);
    if (cachedCounts && !cachedCounts.expired) {
      const derived = deriveCountFromStatusCounts(cachedCounts.value, filter);
      if (derived !== null) return derived;
    }
    // Wait for an in-flight WorkspaceStatusCounts query to avoid firing a duplicate getCountFromServer on cold mount
    const inFlightCounts =
      getInFlightPromise<WorkspaceStatusCounts>(`counts:${workspaceId}:c`) ??
      getInFlightPromise<WorkspaceStatusCounts>(`counts:${workspaceId}:f`);
    if (inFlightCounts) {
      try {
        const resolvedCounts = await inFlightCounts;
        const derived = deriveCountFromStatusCounts(resolvedCounts, filter);
        if (derived !== null) return derived;
      } catch {
        // fallback to direct count query
      }
    }
    const cached = readCachedValue<number>(cacheKey);
    if (cached && !cached.expired) {
      return cached.value;
    }
  }

  return dedupeInFlight(`fcount:${workspaceId}:${sig}:${options.forceRefresh ? 'f' : 'c'}`, async () => {
    const colRef = collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects');
    const colPath = `${WORKSPACE_COLLECTION}/${workspaceId}/projects`;
    try {
      const snap = await getCountFromServer(
        query(colRef, ...buildFilterConstraints(workspaceId, filter))
      );
      const count = snap.data().count;
      writeCachedValue(cacheKey, count, CACHE_TTL.FILTERED_COUNT_MS, { workspaceId });
      return count;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  });
}

export async function fetchProjectsServerPage(
  workspaceId: string,
  options: ServerProjectPageFilter = {}
): Promise<ServerProjectPageResult> {
  const pageSize = Math.min(SERVER_PAGE_SIZE, Math.max(1, options.pageSize ?? SERVER_PAGE_SIZE));
  const sortBy: ServerProjectSort = options.sortBy ?? 'newest';
  const filterSig = buildFilterSignature(options);
  const cursorKey = serializeCursorKey(options.cursor, sortBy);
  const cacheKey = `page:${workspaceId}:${filterSig}:${sortBy}:${cursorKey}:${pageSize}`;

  if (!options.forceRefresh) {
    const cached = readCachedValue<PersistedServerPage>(cacheKey);
    if (cached && !cached.expired) {
      let totalMatching = cached.value.totalMatching;
      if (options.includeCount && typeof totalMatching !== 'number') {
        totalMatching = await fetchFilteredProjectsCount(workspaceId, options);
      }
      return {
        items: cached.value.items,
        lastDoc: null,
        lastCursorValues: cached.value.lastCursorValues,
        hasMore: cached.value.hasMore,
        totalMatching,
      };
    }
  }

  return dedupeInFlight(
    `${cacheKey}:${options.includeCount ? '1' : '0'}:${options.forceRefresh ? 'f' : 'c'}`,
    async () => {
      const colRef = collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects');
      const colPath = `${WORKSPACE_COLLECTION}/${workspaceId}/projects`;

      const constraints: QueryConstraint[] = [
        ...buildFilterConstraints(workspaceId, options),
        ...buildOrderConstraints(sortBy),
      ];
      if (options.cursor) {
        if (Array.isArray(options.cursor)) {
          constraints.push(startAfter(...options.cursor));
        } else {
          constraints.push(startAfter(options.cursor));
        }
      }
      constraints.push(limit(pageSize));

      try {
        const [pageSnap, totalMatching] = await Promise.all([
          getDocs(query(colRef, ...constraints)),
          options.includeCount
            ? fetchFilteredProjectsCount(workspaceId, options, {
                forceRefresh: options.forceRefresh,
              })
            : Promise.resolve(undefined),
        ]);

        const items = pageSnap.docs
          .map((d) => mapDocToProject(d.id, d.data() as Record<string, unknown>))
          .filter((rec) => !isSampleProject(rec));

        const lastDoc =
          pageSnap.docs.length > 0 ? pageSnap.docs[pageSnap.docs.length - 1] : null;
        const lastItem = items.length > 0 ? items[items.length - 1] : null;
        const lastCursorValues = lastItem ? extractCursorValues(lastItem, sortBy) : null;
        const hasMore = pageSnap.docs.length === pageSize;

        // Closed historical items are strictly immutable per firestore.rules -> longer TTL
        const isClosedArchive = options.status === 'close' && !options.isDeleted;
        const ttl = isClosedArchive
          ? CACHE_TTL.CLOSED_ARCHIVE_PAGE_MS
          : CACHE_TTL.ACTIVE_PAGE_MS;

        writeCachedValue<PersistedServerPage>(
          cacheKey,
          {
            items,
            lastCursorValues,
            hasMore,
            totalMatching,
          },
          ttl,
          { workspaceId, isPageCache: true }
        );

        return {
          items,
          lastDoc,
          lastCursorValues,
          hasMore,
          totalMatching,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colPath);
      }
    }
  );
}

/**
 * Fetches ONLY non-closed active queue projects (`open`, `in_progress`, `close_breakdown`, `sent_to_mkt`)
 * bounded by limit(maxItems). Uses persistent cache + in-flight dedup so F5 refreshes
 * within the cooldown window cost 0 Firestore reads.
 */
export async function fetchActiveQueueProjects(
  workspaceId: string,
  maxItems = ACTIVE_QUEUE_LIMIT,
  options: { forceRefresh?: boolean } = {}
): Promise<ProjectRecord[]> {
  if (!options.forceRefresh) {
    const cached = getCachedActiveQueueProjects(workspaceId);
    if (cached && cached.withinCooldown) {
      return cached.items;
    }
  }

  return dedupeInFlight(`activeQueue:${workspaceId}:${maxItems}`, async () => {
    const colRef = collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects');
    const colPath = `${WORKSPACE_COLLECTION}/${workspaceId}/projects`;
    try {
      const snap = await getDocs(
        query(
          colRef,
          where('workspaceId', '==', workspaceId),
          where('isDeleted', '==', false),
          where('status', 'in', ['open', 'in_progress', 'close_breakdown', 'sent_to_mkt']),
          orderBy('reportedAtMs', 'desc'),
          limit(maxItems)
        )
      );
      const items = snap.docs
        .map((d) => mapDocToProject(d.id, d.data() as Record<string, unknown>))
        .filter((rec) => !isSampleProject(rec));
      saveCachedActiveQueueProjects(workspaceId, items, true);
      return items;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  });
}

export function subscribeActiveQueueProjects(
  workspaceId: string,
  onData: (activeQueue: ProjectRecord[]) => void,
  onError?: (err: Error) => void,
  maxItems = ACTIVE_QUEUE_LIMIT
): () => void {
  const q = query(
    collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects'),
    where('workspaceId', '==', workspaceId),
    where('isDeleted', '==', false),
    where('status', 'in', ['open', 'in_progress', 'close_breakdown', 'sent_to_mkt']),
    orderBy('reportedAtMs', 'desc'),
    limit(maxItems)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToProject(d.id, d.data() as Record<string, unknown>))
        .filter((rec) => !isSampleProject(rec));
      saveCachedActiveQueueProjects(workspaceId, items, true);
      onData(items);
    },
    (err) => {
      console.error('subscribeActiveQueueProjects error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

/**
 * Loads all active projects on explicit user request (e.g., Full Dashboard Analytics or text search across history)
 * using sequential cursor pagination and caches them in Memory + IndexedDB (15 min) across F5 refreshes.
 */
export async function fetchAllProjectsOnRequest(
  workspaceId: string,
  onProgress?: (loaded: number) => void,
  options: { forceRefresh?: boolean } = {}
): Promise<ProjectRecord[]> {
  if (!options.forceRefresh) {
    const cached = workspaceFullCatalogCache.get(workspaceId);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL.FULL_CATALOG_MS) {
      onProgress?.(cached.items.length);
      return cached.items;
    }

    const idbCached = await readIdbCache<ProjectRecord[]>(`fullCatalog:${workspaceId}`);
    if (idbCached) {
      workspaceFullCatalogCache.set(workspaceId, {
        items: idbCached.value,
        fetchedAt: idbCached.savedAt,
      });
      onProgress?.(idbCached.value.length);
      return idbCached.value;
    }
  }

  return dedupeInFlight(`fullCatalog:${workspaceId}:${options.forceRefresh ? 'f' : 'c'}`, async () => {
    const colRef = collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects');
    const colPath = `${WORKSPACE_COLLECTION}/${workspaceId}/projects`;
    const all: ProjectRecord[] = [];
    let cursor: QueryDocumentSnapshot | null = null;
    const CHUNK_SIZE = 250;

    try {
      for (let guard = 0; guard < 30; guard += 1) {
        const constraints: QueryConstraint[] = [
          where('workspaceId', '==', workspaceId),
          where('isDeleted', '==', false),
          orderBy('reportedAtMs', 'desc'),
          orderBy(documentId(), 'desc'),
        ];
        if (cursor) constraints.push(startAfter(cursor));
        constraints.push(limit(CHUNK_SIZE));

        const snap = await getDocs(query(colRef, ...constraints));
        if (snap.empty) break;

        snap.docs.forEach((d) => {
          const rec = mapDocToProject(d.id, d.data() as Record<string, unknown>);
          if (!isSampleProject(rec)) all.push(rec);
        });
        onProgress?.(all.length);

        if (snap.docs.length < CHUNK_SIZE) break;
        cursor = snap.docs[snap.docs.length - 1];
      }

      const fetchedAt = Date.now();
      workspaceFullCatalogCache.set(workspaceId, { items: all, fetchedAt });
      void writeIdbCache(`fullCatalog:${workspaceId}`, all, CACHE_TTL.FULL_CATALOG_MS, workspaceId);
      return all;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  });
}

/**
 * Targeted server-first search by user request.
 * Pure numeric queries hit Firestore directly with `where('no', '==', num)` + `limit(33)`.
 * General text queries scan on-demand via IndexedDB/session cache and return client-paginated slices of 33.
 */
export async function searchProjectsByRequest(
  workspaceId: string,
  rawQuery: string,
  filter: {
    plant?: 'ALL' | PlantCode;
    requestType?: 'ALL' | RequestType;
    status?: 'ALL' | ProjectStatus;
    statusIn?: ProjectStatus[];
  } = {}
): Promise<ProjectRecord[]> {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const matchesClientFilter = (p: ProjectRecord): boolean => {
    if (filter.plant && filter.plant !== 'ALL' && p.plant !== filter.plant) return false;
    if (filter.requestType && filter.requestType !== 'ALL' && p.requestType !== filter.requestType) {
      return false;
    }
    if (filter.status && filter.status !== 'ALL' && p.status !== filter.status) return false;
    if (filter.statusIn && filter.statusIn.length > 0 && !filter.statusIn.includes(p.status)) {
      return false;
    }
    return (
      String(p.no).includes(q) ||
      p.newAssy.toLowerCase().includes(q) ||
      p.oldAssy.toLowerCase().includes(q) ||
      p.customer.toLowerCase().includes(q) ||
      p.model.toLowerCase().includes(q) ||
      p.pic.toLowerCase().includes(q) ||
      p.rfqNo.toLowerCase().includes(q)
    );
  };

  // If already cached in memory, filter immediately without extra reads
  const cached = workspaceFullCatalogCache.get(workspaceId);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL.FULL_CATALOG_MS) {
    return cached.items.filter(matchesClientFilter);
  }

  // Exact numeric search (#1033 -> 1033) queries server directly with limit(33)
  const numericToken = q.startsWith('#') ? q.slice(1) : q;
  if (/^\d{1,6}$/.test(numericToken)) {
    const colRef = collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects');
    const colPath = `${WORKSPACE_COLLECTION}/${workspaceId}/projects`;
    try {
      const exactSnap = await getDocs(
        query(
          colRef,
          where('workspaceId', '==', workspaceId),
          where('isDeleted', '==', false),
          where('no', '==', Number(numericToken)),
          limit(SERVER_PAGE_SIZE)
        )
      );
      if (!exactSnap.empty) {
        const directMatches = exactSnap.docs
          .map((d) => mapDocToProject(d.id, d.data() as Record<string, unknown>))
          .filter((rec) => !isSampleProject(rec) && matchesClientFilter(rec));
        if (directMatches.length > 0) {
          return directMatches;
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  }

  // Guard against accidental 1-character non-numeric full-collection scans
  if (q.length < 2) {
    return [];
  }

  // Fallback for substring text search across Assy/Customer/Model/PIC/RFQ by explicit user request
  const all = await fetchAllProjectsOnRequest(workspaceId);
  return all.filter(matchesClientFilter);
}

export function subscribeWorkspaceProjectsFeed(
  workspaceId: string,
  onData: (activeProjects: ProjectRecord[], deletedProjects: ProjectRecord[]) => void,
  onError?: (err: Error) => void,
  maxItems = SERVER_PAGE_SIZE
): () => void {
  const q = query(
    collection(db, WORKSPACE_COLLECTION, workspaceId, 'projects'),
    where('workspaceId', '==', workspaceId),
    orderBy('reportedAtMs', 'desc'),
    limit(maxItems)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const active: ProjectRecord[] = [];
      const deleted: ProjectRecord[] = [];
      snapshot.docs.forEach((d) => {
        const rec = mapDocToProject(d.id, d.data() as Record<string, unknown>);
        if (isSampleProject(rec)) return;
        if (rec.isDeleted) {
          deleted.push(rec);
        } else {
          active.push(rec);
        }
      });
      deleted.sort((a, b) => (b.deletedAtMs ?? 0) - (a.deletedAtMs ?? 0));
      onData(active, deleted);
    },
    (err) => {
      console.error('subscribeWorkspaceProjectsFeed error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export function subscribeBeiProjects(
  workspaceId: string,
  onData: (projects: ProjectRecord[]) => void,
  onError?: (err: Error) => void,
  maxItems = SERVER_PAGE_SIZE
): () => void {
  return subscribeWorkspaceProjectsFeed(
    workspaceId,
    (active) => onData(active),
    onError,
    maxItems
  );
}

export function subscribeDeletedBeiProjects(
  workspaceId: string,
  onData: (projects: ProjectRecord[]) => void,
  onError?: (err: Error) => void,
  maxItems = SERVER_PAGE_SIZE
): () => void {
  return subscribeWorkspaceProjectsFeed(
    workspaceId,
    (_active, deleted) => onData(deleted),
    onError,
    maxItems
  );
}

export async function createBeiProject(
  session: BeiSession,
  input: NpdProjectInput
): Promise<string> {
  const wsRef = doc(db, WORKSPACE_COLLECTION, session.workspaceId);
  const projectId = generateId('proj');
  const projectRef = doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', projectId);
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${projectId}`;

  try {
    await runTransaction(db, async (tx) => {
      const wsSnap = await tx.get(wsRef);
      const currentNo = wsSnap.exists() && typeof wsSnap.data().nextNo === 'number'
        ? wsSnap.data().nextNo
        : 1;
      tx.update(wsRef, { nextNo: currentNo + 1 });

      tx.set(projectRef, {
        id: projectId,
        workspaceId: session.workspaceId,
        no: currentNo,
        plant: input.plant,
        oldAssy: input.oldAssy.trim(),
        newAssy: input.newAssy.trim(),
        model: input.model.trim(),
        customer: normalizeCustomerName(input.customer) || input.customer.trim().toUpperCase(),
        cct: Number.isFinite(input.cct) && input.cct >= 0 ? Math.round(input.cct) : 0,
        pic: (normalizePicName(input.pic) || session.displayName).slice(0, 80),
        volume: input.volume.trim(),
        requestType: input.requestType,
        changeType: input.changeType,
        rfqNo: input.rfqNo.trim(),
        dwgReceived: input.dwgReceived.trim(),
        orderDate: input.orderDate.trim() || todayIso(),
        etdBei: input.etdBei.trim(),
        etaBee: input.etaBee.trim(),
        totalPo: Number.isFinite(input.totalPo) && input.totalPo >= 0 ? Math.round(input.totalPo) : 0,
        status: 'open',
        engProdSections: serializeSectionsForDb(createInitialSectionsMap()),
        bdStartPlan: '',
        bdStartAct: '',
        bdFinishPlan: '',
        bdFinishAct: '',
        engComment: '',
        beeComment: '',
        breakdownClosedBy: '',
        breakdownClosedAtMs: null,
        sentToMktDate: '',
        sentToMktAtMs: null,
        mktClosedBy: '',
        mktComment: '',
        actorCode: session.code,
        createdByUid: `pin_${session.code}`,
        reportedAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        isDeleted: false,
        deletedAtMs: null,
      });
    });
    invalidateProjectsQueryCache(session.workspaceId);
    return projectId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchWorkspaceNextNo(workspaceId: string): Promise<number> {
  const wsRef = doc(db, WORKSPACE_COLLECTION, workspaceId);
  try {
    const wsSnap = await getDoc(wsRef);
    return wsSnap.exists() && typeof wsSnap.data().nextNo === 'number'
      ? wsSnap.data().nextNo
      : 1;
  } catch {
    return 1;
  }
}

/**
 * Creates multiple NPD projects in a batch without putting nextNo update and
 * project setDocs inside the same Firestore writeBatch (avoids same-batch get() conflict).
 * Reserves numbers in chunks of <= 50 to honor firestore.rules.
 */
export async function createBeiProjectsBatch(
  session: BeiSession,
  inputs: NpdProjectInput[]
): Promise<number> {
  if (inputs.length === 0) return 0;

  const wsRef = doc(db, WORKSPACE_COLLECTION, session.workspaceId);
  const wsPath = `${WORKSPACE_COLLECTION}/${session.workspaceId}`;
  const MAX_CHUNK = 50;

  try {
    const wsSnap = await getDoc(wsRef);
    let cursorNo =
      wsSnap.exists() && typeof wsSnap.data().nextNo === 'number'
        ? wsSnap.data().nextNo
        : 1;
    const baseTime = Date.now();
    let createdCount = 0;

    for (let offset = 0; offset < inputs.length; offset += MAX_CHUNK) {
      const slice = inputs.slice(offset, offset + MAX_CHUNK);
      const startNo = cursorNo;
      cursorNo = startNo + slice.length;

      // Reserve numbers for this chunk in a standalone update
      await updateDoc(wsRef, { nextNo: cursorNo });

      // Create projects in parallel sub-chunks of 6 to avoid overwhelming the connection
      for (let j = 0; j < slice.length; j += 6) {
        const sub = slice.slice(j, j + 6);
        await Promise.all(
          sub.map(async (input, subIdx) => {
            const globalIdx = offset + j + subIdx;
            const no = startNo + j + subIdx;
            const projectId = generateId('proj');
            const projectRef = doc(
              db,
              WORKSPACE_COLLECTION,
              session.workspaceId,
              'projects',
              projectId
            );
            try {
              await setDoc(projectRef, {
                id: projectId,
                workspaceId: session.workspaceId,
                no,
                plant: input.plant,
                oldAssy: input.oldAssy.trim(),
                newAssy: input.newAssy.trim(),
                model: input.model.trim(),
                customer: normalizeCustomerName(input.customer) || input.customer.trim().toUpperCase(),
                cct:
                  Number.isFinite(input.cct) && input.cct >= 0
                    ? Math.round(input.cct)
                    : 0,
                pic: (normalizePicName(input.pic) || session.displayName).slice(0, 80),
                volume: input.volume.trim(),
                requestType: input.requestType,
                changeType: input.changeType,
                rfqNo: input.rfqNo.trim(),
                dwgReceived: input.dwgReceived.trim(),
                orderDate: input.orderDate.trim() || todayIso(),
                etdBei: input.etdBei.trim(),
                etaBee: input.etaBee.trim(),
                totalPo:
                  Number.isFinite(input.totalPo) && input.totalPo >= 0
                    ? Math.round(input.totalPo)
                    : 0,
                status: 'open',
                engProdSections: serializeSectionsForDb(createInitialSectionsMap()),
                bdStartPlan: '',
                bdStartAct: '',
                bdFinishPlan: '',
                bdFinishAct: '',
                engComment: '',
                beeComment: '',
                breakdownClosedBy: '',
                breakdownClosedAtMs: null,
                sentToMktDate: '',
                sentToMktAtMs: null,
                mktClosedBy: '',
                mktComment: '',
                actorCode: session.code,
                createdByUid: `pin_${session.code}`,
                // Keep descending order consistent with row order in Excel
                reportedAtMs: baseTime + (inputs.length - globalIdx),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                isDeleted: false,
                deletedAtMs: null,
              });
              createdCount += 1;
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `${wsPath}/projects/${projectId}`);
            }
          })
        );
      }
    }

    invalidateProjectsQueryCache(session.workspaceId);
    return createdCount;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Firestore Error:')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `${wsPath}/projects`);
  }
}

export async function updateNpdProject(
  session: BeiSession,
  projectId: string,
  input: NpdProjectInput
): Promise<void> {
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${projectId}`;
  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', projectId), {
      plant: input.plant,
      oldAssy: input.oldAssy.trim(),
      newAssy: input.newAssy.trim(),
      model: input.model.trim(),
      customer: normalizeCustomerName(input.customer) || input.customer.trim().toUpperCase(),
      cct: Number.isFinite(input.cct) && input.cct >= 0 ? Math.round(input.cct) : 0,
      pic: normalizePicName(input.pic),
      volume: input.volume.trim(),
      requestType: input.requestType,
      changeType: input.changeType,
      rfqNo: input.rfqNo.trim(),
      dwgReceived: input.dwgReceived.trim(),
      orderDate: input.orderDate.trim(),
      etdBei: input.etdBei.trim(),
      etaBee: input.etaBee.trim(),
      totalPo: Number.isFinite(input.totalPo) && input.totalPo >= 0 ? Math.round(input.totalPo) : 0,
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function softDeleteProject(
  session: BeiSession,
  projectId: string
): Promise<void> {
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${projectId}`;
  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', projectId), {
      isDeleted: true,
      deletedAtMs: Date.now(),
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function restoreDeletedProject(
  session: BeiSession,
  projectId: string
): Promise<void> {
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${projectId}`;
  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', projectId), {
      isDeleted: false,
      deletedAtMs: null,
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function permanentDeleteProject(
  session: BeiSession,
  projectId: string
): Promise<void> {
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', projectId));
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function emptyRecycleBin(
  session: BeiSession,
  projectIds: string[]
): Promise<number> {
  if (projectIds.length === 0) return 0;
  const colPath = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects`;
  try {
    for (let i = 0; i < projectIds.length; i += 200) {
      const chunk = projectIds.slice(i, i + 200);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.delete(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', id));
      });
      await batch.commit();
    }
    invalidateProjectsQueryCache(session.workspaceId);
    return projectIds.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, colPath);
  }
}

export async function uploadProjectPhoto(
  session: BeiSession,
  projectId: string,
  sectionId: EngProdSectionId,
  dataUrl: string,
  caption = ''
): Promise<string> {
  const photoId = generateId('pho');
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projectPhotos/${photoId}`;
  try {
    await setDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projectPhotos', photoId), {
      id: photoId,
      workspaceId: session.workspaceId,
      projectId,
      sectionId,
      dataUrl,
      caption: caption.slice(0, 200),
      actorCode: session.code,
      uploadedByUid: `pin_${session.code}`,
      createdAt: serverTimestamp(),
    });
    return photoId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchProjectPhoto(
  workspaceId: string,
  photoId: string
): Promise<ProjectPhoto | null> {
  const idbKey = `photo:${workspaceId}:${photoId}`;
  const cached = await readIdbCache<ProjectPhoto>(idbKey);
  if (cached) return cached.value;

  return dedupeInFlight(idbKey, async () => {
    const path = `${WORKSPACE_COLLECTION}/${workspaceId}/projectPhotos/${photoId}`;
    try {
      const snap = await getDoc(doc(db, WORKSPACE_COLLECTION, workspaceId, 'projectPhotos', photoId));
      if (!snap.exists()) return null;
      const d = snap.data();
      const photo: ProjectPhoto = {
        id: snap.id,
        workspaceId: String(d.workspaceId),
        projectId: String(d.projectId),
        sectionId: d.sectionId as EngProdSectionId,
        dataUrl: String(d.dataUrl),
        caption: String(d.caption || ''),
        actorCode: String(d.actorCode || ''),
        uploadedByUid: String(d.uploadedByUid || ''),
      };
      // Photos are strictly immutable per firestore.rules -> cache long-term in IndexedDB
      void writeIdbCache(idbKey, photo, CACHE_TTL.PHOTO_MS, workspaceId);
      return photo;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  });
}

function mergeSectionStartPlans(
  existing: EngProdSectionsMap,
  plans?: Partial<Record<EngProdSectionId, string>>
): EngProdSectionsMap {
  if (!plans) return existing;
  const next: EngProdSectionsMap = { ...existing };
  ENG_PROD_SECTIONS.forEach((sec) => {
    if (sec in plans) {
      const prev = existing[sec];
      next[sec] = {
        ...prev,
        startPlanDate: (plans[sec] || '').trim().slice(0, 40),
      };
    }
  });
  return next;
}

export async function closeEngProdSection(
  session: BeiSession,
  project: ProjectRecord,
  sectionId: EngProdSectionId,
  remarks: string,
  photoIds: string[],
  closedByName: string
): Promise<void> {
  if (project.requestType !== 'RFP') {
    throw new Error('Hanya item berstatus RFP yang diproses oleh ENG Production.');
  }
  if (project.status !== 'sent_to_mkt') {
    throw new Error('Item belum selesai Send PL to Marketing, belum masuk antrian ENG Production.');
  }

  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${project.id}`;
  const prev = project.engProdSections[sectionId];
  const now = Date.now();
  const nextSections: EngProdSectionsMap = {
    ...project.engProdSections,
    [sectionId]: {
      status: 'close',
      remarks: remarks.trim().slice(0, 1500),
      photoIds: photoIds.slice(0, 5),
      closedBy: (closedByName.trim() || sectionId).slice(0, 80),
      closedAtMs: now,
      updatedAtMs: now,
      startPlanDate: prev?.startPlanDate || '',
    },
  };
  const nextStatus: ProjectStatus = allEngProdSectionsClosed(nextSections)
    ? 'close'
    : 'sent_to_mkt';

  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', project.id), {
      engProdSections: serializeSectionsForDb(nextSections),
      status: nextStatus,
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateEngProdSectionRemarks(
  session: BeiSession,
  project: ProjectRecord,
  sectionId: EngProdSectionId,
  remarks: string,
  photoIds: string[]
): Promise<void> {
  if (project.status !== 'sent_to_mkt') {
    throw new Error('Hanya item yang sedang berjalan di ENG Production yang dapat diperbarui remarks-nya.');
  }

  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${project.id}`;
  const prev = project.engProdSections[sectionId];
  const now = Date.now();
  const nextSections: EngProdSectionsMap = {
    ...project.engProdSections,
    [sectionId]: {
      ...prev,
      remarks: remarks.trim().slice(0, 1500),
      photoIds: photoIds.slice(0, 5),
      updatedAtMs: now,
      startPlanDate: prev?.startPlanDate || '',
    },
  };

  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', project.id), {
      engProdSections: serializeSectionsForDb(nextSections),
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveBreakdownProgress(
  session: BeiSession,
  project: ProjectRecord,
  input: BreakdownInput
): Promise<void> {
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${project.id}`;
  const keepStatus = project.status === 'close_breakdown' || project.status === 'sent_to_mkt';
  const nextStatus: ProjectStatus = keepStatus
    ? project.status
    : input.bdStartAct.trim()
      ? 'in_progress'
      : project.status;

  const payload: Record<string, unknown> = {
    bdStartPlan: input.bdStartPlan.trim(),
    bdStartAct: input.bdStartAct.trim(),
    bdFinishPlan: input.bdFinishPlan.trim(),
    bdFinishAct: input.bdFinishAct.trim(),
    engComment: input.engComment.trim().slice(0, 1500),
    beeComment: input.beeComment.trim().slice(0, 1500),
    actorCode: session.code,
    updatedAt: serverTimestamp(),
  };

  if (input.sectionStartPlans && project.requestType === 'RFP') {
    payload.engProdSections = serializeSectionsForDb(
      mergeSectionStartPlans(project.engProdSections, input.sectionStartPlans)
    );
  }

  if (!keepStatus) {
    payload.status = nextStatus;
  }

  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', project.id), payload);
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function closeBreakdownProject(
  session: BeiSession,
  project: ProjectRecord,
  input: BreakdownInput,
  closedByName: string
): Promise<void> {
  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${project.id}`;
  const now = Date.now();
  const finishAct = input.bdFinishAct.trim() || todayIso();

  const payload: Record<string, unknown> = {
    bdStartPlan: input.bdStartPlan.trim(),
    bdStartAct: input.bdStartAct.trim() || todayIso(),
    bdFinishPlan: input.bdFinishPlan.trim(),
    bdFinishAct: finishAct,
    engComment: input.engComment.trim().slice(0, 1500),
    beeComment: input.beeComment.trim().slice(0, 1500),
    breakdownClosedBy: (closedByName.trim() || 'ENG Breakdown').slice(0, 80),
    breakdownClosedAtMs: now,
    status: 'close_breakdown',
    actorCode: session.code,
    updatedAt: serverTimestamp(),
  };

  if (input.sectionStartPlans && project.requestType === 'RFP') {
    payload.engProdSections = serializeSectionsForDb(
      mergeSectionStartPlans(project.engProdSections, input.sectionStartPlans)
    );
  }

  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', project.id), payload);
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function closeMarketingProject(
  session: BeiSession,
  project: ProjectRecord,
  mktComment: string,
  closedByName: string
): Promise<void> {
  if (project.status !== 'close_breakdown') {
    throw new Error('Hanya item dengan status CLOSE BREAKDOWN yang dapat diproses Send PL to Marketing.');
  }

  const path = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects/${project.id}`;
  const now = Date.now();
  const nextStatus: ProjectStatus = project.requestType === 'RFQ' ? 'close' : 'sent_to_mkt';
  try {
    await updateDoc(doc(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects', project.id), {
      status: nextStatus,
      sentToMktDate: todayIso(),
      sentToMktAtMs: now,
      mktClosedBy: (closedByName.trim() || 'Send PL to Marketing').slice(0, 80),
      mktComment: mktComment.trim().slice(0, 1500),
      actorCode: session.code,
      updatedAt: serverTimestamp(),
    });
    invalidateProjectsQueryCache(session.workspaceId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Permanently deletes any legacy placeholder projects whose ID starts with `sample-`.
 * Two-step commit per Firestore rules: soft-delete first, then hard-delete.
 */
export async function clearAllSampleProjects(session: BeiSession): Promise<number> {
  const wsRef = doc(db, WORKSPACE_COLLECTION, session.workspaceId);
  const colPath = `${WORKSPACE_COLLECTION}/${session.workspaceId}/projects`;

  try {
    const [wsSnap, snap] = await Promise.all([
      getDoc(wsRef),
      getDocs(
        query(
          collection(db, WORKSPACE_COLLECTION, session.workspaceId, 'projects'),
          where('workspaceId', '==', session.workspaceId),
          where('id', '>=', SAMPLE_ID_PREFIX),
          where('id', '<=', `${SAMPLE_ID_PREFIX}\uf8ff`),
          limit(SERVER_PAGE_SIZE)
        )
      ),
    ]);

    const npdCode = wsSnap.exists()
      ? (wsSnap.data() as BeiWorkspace).npdCode || session.code
      : session.code;

    const sampleDocs = snap.docs.filter((d) => d.id.startsWith(SAMPLE_ID_PREFIX));
    if (sampleDocs.length === 0) return 0;

    const now = Date.now();
    const toSoftDelete = sampleDocs.filter((d) => !d.data().isDeleted);

    // Chunk soft-deletes carefully (or run individually) to stay well under per-batch get() limits
    for (let i = 0; i < toSoftDelete.length; i += 8) {
      await Promise.all(
        toSoftDelete.slice(i, i + 8).map((d) =>
          updateDoc(d.ref, {
            isDeleted: true,
            deletedAtMs: now,
            actorCode: npdCode,
            updatedAt: serverTimestamp(),
          })
        )
      );
    }

    for (let i = 0; i < sampleDocs.length; i += 200) {
      const batch = writeBatch(db);
      sampleDocs.slice(i, i + 200).forEach((d) => {
        batch.delete(d.ref);
      });
      await batch.commit();
    }

    invalidateProjectsQueryCache(session.workspaceId);
    return sampleDocs.length;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('offline') || msg.includes('does not exist')) {
      return 0;
    }
    handleFirestoreError(err, OperationType.DELETE, colPath);
  }
}

