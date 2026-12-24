import {
  BeiRole,
  BeiWorkspace,
  DashboardRecord,
  ENG_PROD_SECTIONS,
  EngProdSectionId,
  EngProdSectionsMap,
  LicenseSlotKey,
  ProjectRecord,
  ProjectStatus,
  SectionProgressEntry,
  WorkspaceAccountNames,
} from '../types/bei';

export const DEFAULT_WORKSPACE_ID = 'bei-drawing-2026';
export const DEFAULT_WORKSPACE_NAME = 'EPROD - Engineering Progress Drawing';
export const SAMPLE_ID_PREFIX = 'sample-';

export function isSampleProject(project: Pick<ProjectRecord, 'id'>): boolean {
  return project.id.startsWith(SAMPLE_ID_PREFIX);
}

export const DEFAULT_PINS = {
  managerCode: '111111',
  npdCode: '222222',
  engBreakdownCode: '333333',
  engMarketingCode: '444444',
  adminCode: '999999',
  prodJointDrawingCode: '201111',
  prodHousingDrawingCode: '202222',
  prodLayoutJigCode: '203333',
  prodJsAccCode: '204444',
  prodDrawingVisualCode: '205555',
  prodJsFinishingCode: '206666',
} as const;

export const DEFAULT_ACCOUNT_NAMES: WorkspaceAccountNames = {
  manager: 'Manager Engineering',
  admin: 'Admin Lisensi',
  npd: 'NPD PIC',
  eng_breakdown: 'ENG Breakdown',
  eng_marketing: 'Send PL to Marketing',
  prod_joint_drawing: 'PIC Joint Drawing',
  prod_housing_drawing: 'PIC Housing Drawing',
  prod_layout_jig: 'PIC Layout Jig',
  prod_js_acc: 'PIC J/S Acc',
  prod_drawing_visual: 'PIC Drawing Visual',
  prod_js_finishing: 'PIC J/S Finishing',
};

export type WorkspaceCodeField =
  | 'managerCode'
  | 'adminCode'
  | 'npdCode'
  | 'engBreakdownCode'
  | 'engMarketingCode'
  | 'prodJointDrawingCode'
  | 'prodHousingDrawingCode'
  | 'prodLayoutJigCode'
  | 'prodJsAccCode'
  | 'prodDrawingVisualCode'
  | 'prodJsFinishingCode';

export interface LicenseSlotMeta {
  slotKey: LicenseSlotKey;
  codeField: WorkspaceCodeField;
  role: BeiRole;
  sectionId: EngProdSectionId | '';
  title: string;
  subtitle: string;
  defaultCode: string;
  defaultName: string;
  badgeClass: string;
}

export const LICENSE_SLOT_META: readonly LicenseSlotMeta[] = [
  {
    slotKey: 'manager',
    codeField: 'managerCode',
    role: 'manager',
    sectionId: '',
    title: 'Manager (Read-Only)',
    subtitle: 'Lihat Monitoring & Dashboard secara read-only (PIN wajib 111111 atau sesuai kebijakan).',
    defaultCode: DEFAULT_PINS.managerCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.manager,
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  {
    slotKey: 'npd',
    codeField: 'npdCode',
    role: 'npd',
    sectionId: '',
    title: 'NPD (Input Project)',
    subtitle: 'Input form project baru & kelola antrian; nama PIC otomatis dari lisensi.',
    defaultCode: DEFAULT_PINS.npdCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.npd,
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    slotKey: 'prod_joint_drawing',
    codeField: 'prodJointDrawingCode',
    role: 'eng_production',
    sectionId: 'Joint Drawing',
    title: 'ENG Prod — Joint Drawing',
    subtitle: 'Lisensi section Joint Drawing (khusus RFP).',
    defaultCode: DEFAULT_PINS.prodJointDrawingCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.prod_joint_drawing,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    slotKey: 'prod_housing_drawing',
    codeField: 'prodHousingDrawingCode',
    role: 'eng_production',
    sectionId: 'Housing Drawing',
    title: 'ENG Prod — Housing Drawing',
    subtitle: 'Lisensi section Housing Drawing (khusus RFP).',
    defaultCode: DEFAULT_PINS.prodHousingDrawingCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.prod_housing_drawing,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    slotKey: 'prod_layout_jig',
    codeField: 'prodLayoutJigCode',
    role: 'eng_production',
    sectionId: 'Layout Jig',
    title: 'ENG Prod — Layout Jig',
    subtitle: 'Lisensi section Layout Jig (khusus RFP).',
    defaultCode: DEFAULT_PINS.prodLayoutJigCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.prod_layout_jig,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    slotKey: 'prod_js_acc',
    codeField: 'prodJsAccCode',
    role: 'eng_production',
    sectionId: 'J/S Acc',
    title: 'ENG Prod — J/S Acc',
    subtitle: 'Lisensi section J/S Acc (khusus RFP).',
    defaultCode: DEFAULT_PINS.prodJsAccCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.prod_js_acc,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    slotKey: 'prod_drawing_visual',
    codeField: 'prodDrawingVisualCode',
    role: 'eng_production',
    sectionId: 'Drawing Visual',
    title: 'ENG Prod — Drawing Visual',
    subtitle: 'Lisensi section Drawing Visual (khusus RFP).',
    defaultCode: DEFAULT_PINS.prodDrawingVisualCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.prod_drawing_visual,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    slotKey: 'prod_js_finishing',
    codeField: 'prodJsFinishingCode',
    role: 'eng_production',
    sectionId: 'J/S Finishing',
    title: 'ENG Prod — J/S Finishing',
    subtitle: 'Lisensi section J/S Finishing (khusus RFP).',
    defaultCode: DEFAULT_PINS.prodJsFinishingCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.prod_js_finishing,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  {
    slotKey: 'eng_breakdown',
    codeField: 'engBreakdownCode',
    role: 'eng_breakdown',
    sectionId: '',
    title: 'ENG Breakdown',
    subtitle: 'Jadwal Start Plan (BD & 6 Section) dan Close Breakdown.',
    defaultCode: DEFAULT_PINS.engBreakdownCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.eng_breakdown,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    slotKey: 'eng_marketing',
    codeField: 'engMarketingCode',
    role: 'eng_marketing',
    sectionId: '',
    title: 'Send PL to Marketing',
    subtitle: 'Kirim PL ke Marketing (RFP lanjut ENG Prod, RFQ Close Total).',
    defaultCode: DEFAULT_PINS.engMarketingCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.eng_marketing,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    slotKey: 'admin',
    codeField: 'adminCode',
    role: 'admin',
    sectionId: '',
    title: 'Admin (Kelola Lisensi)',
    subtitle: 'Mengelola kode PIN 6 digit dan nama PIC/pemegang semua lisensi.',
    defaultCode: DEFAULT_PINS.adminCode,
    defaultName: DEFAULT_ACCOUNT_NAMES.admin,
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
] as const;

export function getSlotKeyFromRole(
  role: BeiRole,
  sectionId: EngProdSectionId | '' = ''
): LicenseSlotKey {
  if (role === 'manager') return 'manager';
  if (role === 'admin') return 'admin';
  if (role === 'npd') return 'npd';
  if (role === 'eng_breakdown') return 'eng_breakdown';
  if (role === 'eng_marketing') return 'eng_marketing';
  switch (sectionId) {
    case 'Joint Drawing':
      return 'prod_joint_drawing';
    case 'Housing Drawing':
      return 'prod_housing_drawing';
    case 'Layout Jig':
      return 'prod_layout_jig';
    case 'J/S Acc':
      return 'prod_js_acc';
    case 'Drawing Visual':
      return 'prod_drawing_visual';
    case 'J/S Finishing':
      return 'prod_js_finishing';
    default:
      return 'prod_joint_drawing';
  }
}

export function buildAccountNamesWithDefaults(
  raw?: Partial<Record<LicenseSlotKey, string>> | null
): WorkspaceAccountNames {
  return {
    manager: raw?.manager?.trim() || DEFAULT_ACCOUNT_NAMES.manager,
    admin: raw?.admin?.trim() || DEFAULT_ACCOUNT_NAMES.admin,
    npd: raw?.npd?.trim() || DEFAULT_ACCOUNT_NAMES.npd,
    eng_breakdown: raw?.eng_breakdown?.trim() || DEFAULT_ACCOUNT_NAMES.eng_breakdown,
    eng_marketing: raw?.eng_marketing?.trim() || DEFAULT_ACCOUNT_NAMES.eng_marketing,
    prod_joint_drawing: raw?.prod_joint_drawing?.trim() || DEFAULT_ACCOUNT_NAMES.prod_joint_drawing,
    prod_housing_drawing:
      raw?.prod_housing_drawing?.trim() || DEFAULT_ACCOUNT_NAMES.prod_housing_drawing,
    prod_layout_jig: raw?.prod_layout_jig?.trim() || DEFAULT_ACCOUNT_NAMES.prod_layout_jig,
    prod_js_acc: raw?.prod_js_acc?.trim() || DEFAULT_ACCOUNT_NAMES.prod_js_acc,
    prod_drawing_visual:
      raw?.prod_drawing_visual?.trim() || DEFAULT_ACCOUNT_NAMES.prod_drawing_visual,
    prod_js_finishing: raw?.prod_js_finishing?.trim() || DEFAULT_ACCOUNT_NAMES.prod_js_finishing,
  };
}

export function getWorkspaceSlotCode(ws: BeiWorkspace, slotKey: LicenseSlotKey): string {
  const meta = LICENSE_SLOT_META.find((m) => m.slotKey === slotKey);
  if (!meta) return '';
  return ws[meta.codeField] || meta.defaultCode;
}

export function normalizeLicenseNameKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function formatCanonicalLicenseName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) => {
      // Preserve intentional acronyms/codes like PIC, NPD, ENG, J/S, IT
      if (/^[A-Z0-9./-]{2,5}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

const RESERVED_TRIVIAL_PINS = new Set([
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '123456',
  '654321',
]);

export function generateBeiPin(): string {
  for (let i = 0; i < 32; i += 1) {
    const candidate = String(100000 + Math.floor(Math.random() * 900000));
    if (!RESERVED_TRIVIAL_PINS.has(candidate)) return candidate;
  }
  return String(100000 + (Date.now() % 900000));
}

export const SECTION_SHORT_LABEL: Record<EngProdSectionId, string> = {
  'Joint Drawing': 'Joint Dwg',
  'Housing Drawing': 'Housing Dwg',
  'Layout Jig': 'Layout Jig',
  'J/S Acc': 'J/S Acc',
  'Drawing Visual': 'Dwg Visual',
  'J/S Finishing': 'J/S Finish',
};

export const SECTION_PIN_LIST: Array<{
  sectionId: EngProdSectionId;
  code: string;
  slotKey: LicenseSlotKey;
  field:
    | 'prodJointDrawingCode'
    | 'prodHousingDrawingCode'
    | 'prodLayoutJigCode'
    | 'prodJsAccCode'
    | 'prodDrawingVisualCode'
    | 'prodJsFinishingCode';
}> = [
  { sectionId: 'Joint Drawing', code: DEFAULT_PINS.prodJointDrawingCode, slotKey: 'prod_joint_drawing', field: 'prodJointDrawingCode' },
  { sectionId: 'Housing Drawing', code: DEFAULT_PINS.prodHousingDrawingCode, slotKey: 'prod_housing_drawing', field: 'prodHousingDrawingCode' },
  { sectionId: 'Layout Jig', code: DEFAULT_PINS.prodLayoutJigCode, slotKey: 'prod_layout_jig', field: 'prodLayoutJigCode' },
  { sectionId: 'J/S Acc', code: DEFAULT_PINS.prodJsAccCode, slotKey: 'prod_js_acc', field: 'prodJsAccCode' },
  { sectionId: 'Drawing Visual', code: DEFAULT_PINS.prodDrawingVisualCode, slotKey: 'prod_drawing_visual', field: 'prodDrawingVisualCode' },
  { sectionId: 'J/S Finishing', code: DEFAULT_PINS.prodJsFinishingCode, slotKey: 'prod_js_finishing', field: 'prodJsFinishingCode' },
];

export const ROLE_META: Record<
  BeiRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
    accentHex: string;
  }
> = {
  manager: {
    label: 'Manager (Read-Only)',
    shortLabel: 'Manager',
    description: 'Pantau Monitoring & Dashboard secara read-only.',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    accentHex: '#0f172a',
  },
  admin: {
    label: 'Admin Lisensi',
    shortLabel: 'Admin Lisensi',
    description: 'Kelola kredensial PIN 6 digit & nama PIC setiap lisensi.',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    accentHex: '#7c3aed',
  },
  npd: {
    label: 'NPD',
    shortLabel: 'NPD',
    description: 'Input form project & pantau antrian (tanpa Proses Breakdown).',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    accentHex: '#0284c7',
  },
  eng_production: {
    label: 'ENG Production',
    shortLabel: 'ENG Prod',
    description: '6 lisensi section terpisah — khusus RFP setelah Send PL to Marketing.',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    accentHex: '#ea580c',
  },
  eng_breakdown: {
    label: 'ENG Breakdown',
    shortLabel: 'Breakdown',
    description: 'Filter antrian NPD, atur Start Plan BD & 6 section, lalu Close Breakdown.',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    accentHex: '#4f46e5',
  },
  eng_marketing: {
    label: 'Send PL to Marketing',
    shortLabel: 'Send PL MKT',
    description: 'Kirim PL untuk item Close Breakdown (RFP → ENG Prod, RFQ → Close Total).',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    accentHex: '#059669',
  },
};

export const STATUS_META: Record<
  ProjectStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  open: {
    label: 'OPEN',
    shortLabel: 'OPEN',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    dotClass: 'bg-orange-500',
  },
  in_progress: {
    label: 'IN PROGRESS',
    shortLabel: 'PROGRESS',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-500',
  },
  close_breakdown: {
    label: 'CLOSE BREAKDOWN',
    shortLabel: 'ANTRI PL MKT',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dotClass: 'bg-indigo-500',
  },
  sent_to_mkt: {
    label: 'SEND PL DONE',
    shortLabel: 'ANTRI PROD',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    dotClass: 'bg-cyan-500',
  },
  close: {
    label: 'CLOSE TOTAL',
    shortLabel: 'CLOSE',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
};

export function createInitialSectionsMap(): EngProdSectionsMap {
  const emptyEntry = (): SectionProgressEntry => ({
    status: 'open',
    remarks: '',
    photoIds: [],
    closedBy: '',
    closedAtMs: null,
    updatedAtMs: null,
    startPlanDate: '',
  });
  return {
    'Joint Drawing': emptyEntry(),
    'Housing Drawing': emptyEntry(),
    'Layout Jig': emptyEntry(),
    'J/S Acc': emptyEntry(),
    'Drawing Visual': emptyEntry(),
    'J/S Finishing': emptyEntry(),
  };
}

export function countClosedSections(sections: EngProdSectionsMap): number {
  return ENG_PROD_SECTIONS.filter((sec) => sections[sec]?.status === 'close').length;
}

export function allEngProdSectionsClosed(sections: EngProdSectionsMap): boolean {
  return countClosedSections(sections) === ENG_PROD_SECTIONS.length;
}

export function formatDateTimeId(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso || iso === '-') return '—';
  const parsed = parseDateFlexible(iso);
  if (!parsed) return iso;
  const [y, m, d] = parsed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type QueueTargetKind = 'breakdown' | 'marketing' | 'production' | 'monitoring';
export type DueStatus = 'overdue' | 'today' | 'upcoming' | 'none';

export interface TargetDateInfo {
  iso: string;
  label: string;
}

export interface DueEvaluation {
  status: DueStatus;
  diffDays: number | null;
  badgeText: string;
  rowClass: string;
  badgeClass: string;
  dateTextClass: string;
}

/**
 * Resolves the active queue's nearest relevant schedule date (Start Plan / Due / STD Date)
 * normalized to YYYY-MM-DD for sorting and overdue highlighting.
 */
export function getTargetDateForQueue(
  p: ProjectRecord,
  queue: QueueTargetKind,
  sectionId?: EngProdSectionId
): TargetDateInfo {
  const pick = (candidates: Array<[string | undefined, string]>): TargetDateInfo => {
    for (const [raw, label] of candidates) {
      const parsed = parseDateFlexible(raw);
      if (parsed) return { iso: parsed, label };
    }
    return { iso: '', label: '' };
  };

  if (queue === 'production') {
    const secStart = sectionId ? p.engProdSections[sectionId]?.startPlanDate : '';
    return pick([
      [secStart, 'Start Plan'],
      [p.bdStartPlan, 'BD Start'],
      [p.etdBei, 'ETD BEI'],
      [p.etaBee, 'ETA BEE'],
    ]);
  }
  if (queue === 'marketing') {
    return pick([
      [p.etdBei, 'ETD BEI'],
      [p.bdFinishPlan, 'BD Finish'],
      [p.etaBee, 'ETA BEE'],
    ]);
  }
  if (queue === 'breakdown') {
    return pick([
      [p.bdStartPlan, 'Start Plan'],
      [p.bdFinishPlan, 'Finish Plan'],
      [p.etdBei, 'ETD BEI'],
      [p.etaBee, 'ETA BEE'],
    ]);
  }
  // monitoring
  return pick([
    [p.etdBei, 'ETD BEI'],
    [p.bdStartPlan, 'Start Plan'],
    [p.etaBee, 'ETA BEE'],
  ]);
}

export function evaluateDueStatus(targetIso: string, isDone = false): DueEvaluation {
  if (isDone || !targetIso) {
    return {
      status: 'none',
      diffDays: null,
      badgeText: '',
      rowClass: '',
      badgeClass: '',
      dateTextClass: 'text-[#0B162C]',
    };
  }
  const today = todayIso();
  const diff = diffDaysIso(today, targetIso);
  if (diff === null) {
    return {
      status: 'none',
      diffDays: null,
      badgeText: '',
      rowClass: '',
      badgeClass: '',
      dateTextClass: 'text-[#0B162C]',
    };
  }
  if (diff < 0) {
    const daysLate = Math.abs(diff);
    return {
      status: 'overdue',
      diffDays: diff,
      badgeText: `LEWAT ${daysLate} HARI`,
      rowClass: 'border-l-4 border-l-rose-500 bg-rose-50/70 hover:bg-rose-50',
      badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
      dateTextClass: 'text-rose-700 font-extrabold',
    };
  }
  if (diff === 0) {
    return {
      status: 'today',
      diffDays: 0,
      badgeText: 'HARI INI',
      rowClass: 'border-l-4 border-l-amber-500 bg-amber-50/60 hover:bg-amber-50',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      dateTextClass: 'text-amber-700 font-extrabold',
    };
  }
  return {
    status: 'upcoming',
    diffDays: diff,
    badgeText: diff <= 3 ? `H-${diff}` : '',
    rowClass: '',
    badgeClass: diff <= 3 ? 'bg-sky-50 text-sky-700 border-sky-200' : '',
    dateTextClass: 'text-[#0B162C]',
  };
}

/**
 * Sorts active queue projects with the most overdue / nearest target date at the top.
 * Undated projects fall below dated items, ordered by newest reportedAtMs first.
 */
export function compareProjectsByNearestDue(
  a: ProjectRecord,
  b: ProjectRecord,
  queue: QueueTargetKind,
  sectionId?: EngProdSectionId
): number {
  const isoA = getTargetDateForQueue(a, queue, sectionId).iso;
  const isoB = getTargetDateForQueue(b, queue, sectionId).iso;
  if (isoA && isoB && isoA !== isoB) {
    return isoA.localeCompare(isoB);
  }
  if (isoA && !isoB) return -1;
  if (!isoA && isoB) return 1;
  return (b.reportedAtMs || 0) - (a.reportedAtMs || 0);
}

export function formatNumber(n: number | null | undefined, maxDecimals = 1): string {
  if (n == null || Number.isNaN(n)) return '–';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxDecimals }).format(n);
}

export function formatPercent(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '–';
  return `${formatNumber(n, 1)}%`;
}

export function medianOf(values: Array<number | null | undefined>): number | null {
  const valid = values
    .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v))
    .sort((a, b) => a - b);
  if (!valid.length) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

/** Canonical typo & alias mapping for Customer names */
export const CUSTOMER_ALIAS_MAP: Record<string, string> = {
  'HIATCHI INDONESIA': 'HITACHI INDONESIA',
  'HITACHI INDONESA': 'HITACHI INDONESIA',
  'HITACHI INDOENSIA': 'HITACHI INDONESIA',
  'SUMITOMO INDOENSIA': 'SUMITOMO INDONESIA',
  'SUMITOMO INDONESA': 'SUMITOMO INDONESIA',
  'SADEN INDONESIA': 'SANDEN INDONESIA',
  SANDEN: 'SANDEN INDONESIA',
  KYEOSHA: 'KYOEISHA',
  KYOEISYA: 'KYOEISHA',
  CAT: 'CATERPILLAR',
  'YAMATO ENGINE': 'YAMATO',
};

/** Canonical typo & casing mapping for PIC names */
export const PIC_ALIAS_MAP: Record<string, string> = {
  mustain: 'Mustain',
  ramlan: 'Ramlan',
  gina: 'Gina',
  pii: 'Pii',
  sapii: 'Pii',
  fuzi: 'Fuji',
  fuji: 'Fuji',
  mifta: 'Miefta',
  miefta: 'Miefta',
  zulfa: 'Zulva',
  zulva: 'Zulva',
  dhimas: 'Dimas',
  dimas: 'Dimas',
  amel: 'Amellia',
  amellia: 'Amellia',
  retno: 'Retno',
  rafif: 'Rafif',
  rangga: 'Rangga',
  tsaqif: 'Tsaqif',
  'muhamad s': 'Muhamad S',
  amar: 'Amar',
  prabu: 'Prabu',
  rudi: 'Rudi',
  wawan: 'Wawan',
  kurniawan: 'Kurniawan',
  safira: 'Safira',
  puji: 'Puji',
  'sarif h': 'Sarif H',
  acep: 'Acep',
  bella: 'Bella',
  'dina r': 'Dina R',
  djarkasih: 'Djarkasih',
  elina: 'Elina',
  haeti: 'Haeti',
  larasati: 'Larasati',
  novi: 'Novi',
  nurul: 'Nurul',
  rizky: 'Rizky',
  solihin: 'Solihin',
  widy: 'Widy',
  wiwi: 'Wiwi',
  zeedan: 'Zeedan',
};

export function normalizeCustomerName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().toUpperCase();
  if (!cleaned || cleaned === '-') return '';
  return CUSTOMER_ALIAS_MAP[cleaned] ?? cleaned;
}

export function normalizePicName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned === '-') return '';
  if (cleaned.includes('/')) {
    return cleaned
      .split('/')
      .map((part) => {
        const p = part.trim();
        if (!p) return '';
        return PIC_ALIAS_MAP[p.toLowerCase()] ?? p;
      })
      .filter(Boolean)
      .join(' / ');
  }
  return PIC_ALIAS_MAP[cleaned.toLowerCase()] ?? cleaned;
}

/** Parses standard AND Indonesian abbreviated month names (Mei, Agu, Okt, Des, etc.) */
const MONTH_MAP: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  mei: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  aug: 7,
  agu: 7,
  agustus: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  okt: 9,
  oktober: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  des: 11,
  desember: 11,
  december: 11,
};

export function parseDateFlexible(raw: string | number | null | undefined): string | null {
  if (raw == null) return null;
  if (typeof raw === 'number' && raw > 40000 && raw < 55000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + raw * 86400000);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (!s || s === '-' || s.toLowerCase() === 'null') return null;

  const gd = s.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})\)$/);
  if (gd) {
    const dt = new Date(Date.UTC(Number(gd[1]), Number(gd[2]), Number(gd[3])));
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.slice(0, 10);

  const m = s.match(/^(\d{1,2})[-\/\s]([A-Za-z]{3,9}|\d{1,2})[-\/\s](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const monToken = m[2].toLowerCase();
    const mo = /^\d+$/.test(monToken) ? Number(monToken) - 1 : MONTH_MAP[monToken];
    let yr = Number(m[3]);
    if (yr < 100) yr += 2000;
    if (mo == null || mo < 0 || mo > 11 || day < 1 || day > 31) return null;
    const dt = new Date(Date.UTC(yr, mo, day));
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toISOString().slice(0, 10);
  }

  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return null;
}

export function diffDaysIso(fromIso: string | null, toIso: string | null): number | null {
  if (!fromIso || !toIso) return null;
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

export function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '"' && inQuotes && next === '"') {
      cell += '"';
      i += 1;
    } else if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !inQuotes) {
      if (c === '\r' && next === '\n') i += 1;
      row.push(cell);
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += c;
    }
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

function cleanCell(val: string | undefined): string {
  const s = (val ?? '').trim();
  return s === '-' ? '' : s;
}

function parseNumberOrNull(val: string | undefined): number | null {
  if (val == null) return null;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned || cleaned === '-') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function normalizeDashboardStatus(raw: string): string {
  const s = raw.trim().toUpperCase();
  if (!s) return 'OPEN';
  if (s === 'CLOSE' || s === 'CLOSED' || s === 'DONE' || s === 'COMPLETE') return 'CLOSE';
  if (s.includes('BREAKDOWN')) return 'CLOSE BREAKDOWN';
  if (s.includes('PROG')) return 'ON PROGRESS';
  if (s.includes('HOLD') || s.includes('PENDING')) return 'ON HOLD';
  if (s.includes('CANCEL')) return 'CANCEL';
  return s;
}

export function normalizeBeiCsvRows(
  rows: string[][],
  source: 'csv' | 'sheet' = 'csv'
): DashboardRecord[] {
  if (!rows.length) return [];

  const records: DashboardRecord[] = [];
  const today = todayIso();

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r || r.length < 10) continue;

    // Skip multi-row headers
    const first = (r[0] || '').trim();
    const plant = (r[1] || '').trim().toUpperCase();
    if (!plant || (plant !== 'HE-EXP' && plant !== 'HE-DOM' && !plant.startsWith('HE-'))) {
      continue;
    }

    const oldAssy = cleanCell(r[2]);
    const newAssy = cleanCell(r[3]);
    const model = cleanCell(r[4]);
    const customer = normalizeCustomerName(cleanCell(r[5])) || 'UNKNOWN';
    if (!newAssy && !oldAssy && customer === 'UNKNOWN') continue;

    const cct = parseNumberOrNull(r[6]);
    const pic = normalizePicName(cleanCell(r[7]));
    const volume = cleanCell(r[8]);
    const reqRaw = cleanCell(r[9]).toUpperCase();
    const requestType = reqRaw === 'RFP' || reqRaw === 'RFQ' ? reqRaw : reqRaw || '—';
    const changeRaw = cleanCell(r[10]);
    const changeType = changeRaw || '—';
    const rfqNo = cleanCell(r[11]);

    const dwgRaw = cleanCell(r[12]);
    const dwgReceived = parseDateFlexible(dwgRaw);
    const dwgInvalid = Boolean(dwgRaw && !dwgReceived);

    const orderDate = parseDateFlexible(r[13]);
    const orderMonth = orderDate ? orderDate.slice(0, 7) : null;

    const etdBei = parseDateFlexible(r[14]);
    const etaBee = parseDateFlexible(r[15]);
    const totalPo = parseNumberOrNull(r[16]);

    const startPlan = parseDateFlexible(r[17]);
    const startAct = parseDateFlexible(r[18]);
    const finishPlan = parseDateFlexible(r[19]);
    const finishAct = parseDateFlexible(r[20]);
    const sentToMkt = parseDateFlexible(r[21]);

    const status = normalizeDashboardStatus(cleanCell(r[22]));
    const engComment = cleanCell(r[24]);
    const beeComment = cleanCell(r[26]);
    const mktComment = cleanCell(r[28]);

    const leadTimeDays =
      orderDate && finishAct ? diffDaysIso(orderDate, finishAct) : null;
    const ontimeBreakdown =
      finishPlan && finishAct ? finishAct <= finishPlan : null;
    const agingDays =
      status !== 'CLOSE' && status !== 'CANCEL' && orderDate
        ? Math.max(0, diffDaysIso(orderDate, today) ?? 0)
        : null;

    records.push({
      no: first && /^\d+$/.test(first) ? Number(first) : first || records.length + 1,
      plant,
      old_assy: oldAssy,
      new_assy: newAssy || oldAssy,
      model,
      customer,
      cct,
      pic,
      volume,
      request_type: requestType,
      change_type: changeType,
      rfq_no: rfqNo,
      dwg_received: dwgReceived,
      dwg_received_invalid: dwgInvalid,
      order_date: orderDate,
      order_month: orderMonth,
      etd_bei: etdBei,
      eta_bee: etaBee,
      total_po: totalPo,
      start_plan: startPlan,
      start_act: startAct,
      finish_plan: finishPlan,
      finish_act: finishAct,
      sent_to_mkt: sentToMkt,
      status,
      eng_comment: engComment,
      bee_comment: beeComment,
      mkt_comment: mktComment,
      lead_time_days: leadTimeDays,
      ontime_breakdown: ontimeBreakdown,
      aging_days: agingDays,
      source,
    });
  }

  return records;
}

export function projectToDashboardRecord(p: ProjectRecord): DashboardRecord {
  const today = todayIso();
  const orderDate = parseDateFlexible(p.orderDate);
  const finishPlan = parseDateFlexible(p.bdFinishPlan);
  const finishAct = parseDateFlexible(p.bdFinishAct);
  const statusLabel =
    p.status === 'close'
      ? 'CLOSE'
      : p.status === 'sent_to_mkt'
        ? 'SEND PL DONE'
        : p.status === 'close_breakdown'
          ? 'CLOSE BREAKDOWN'
          : p.status === 'in_progress'
            ? 'ON PROGRESS'
            : 'OPEN';

  return {
    no: p.no,
    plant: p.plant,
    old_assy: p.oldAssy,
    new_assy: p.newAssy,
    model: p.model,
    customer: normalizeCustomerName(p.customer) || p.customer,
    cct: p.cct,
    pic: normalizePicName(p.pic),
    volume: p.volume,
    request_type: p.requestType,
    change_type: p.changeType,
    rfq_no: p.rfqNo,
    dwg_received: parseDateFlexible(p.dwgReceived),
    dwg_received_invalid: Boolean(p.dwgReceived && !parseDateFlexible(p.dwgReceived)),
    order_date: orderDate,
    order_month: orderDate ? orderDate.slice(0, 7) : null,
    etd_bei: parseDateFlexible(p.etdBei),
    eta_bee: parseDateFlexible(p.etaBee),
    total_po: p.totalPo,
    start_plan: parseDateFlexible(p.bdStartPlan),
    start_act: parseDateFlexible(p.bdStartAct),
    finish_plan: finishPlan,
    finish_act: finishAct,
    sent_to_mkt: parseDateFlexible(p.sentToMktDate),
    status: statusLabel,
    eng_comment: p.engComment,
    bee_comment: p.beeComment,
    mkt_comment: p.mktComment,
    lead_time_days: orderDate && finishAct ? diffDaysIso(orderDate, finishAct) : null,
    ontime_breakdown: finishPlan && finishAct ? finishAct <= finishPlan : null,
    aging_days:
      statusLabel !== 'CLOSE' && orderDate ? Math.max(0, diffDaysIso(orderDate, today) ?? 0) : null,
    source: 'live',
  };
}

export function exportDashboardCsv(records: DashboardRecord[], filename = 'BEI_Filtered_Export.csv'): void {
  const headers = [
    'No',
    'Source',
    'Plant',
    'Old / Similar Assy',
    'New Assy',
    'Model',
    'Customer',
    'CCT',
    'PIC',
    'Volume',
    'RFP / RFQ',
    'New / Modif',
    'Rocket/RFQ No.',
    'Dwg Received',
    'Order Date',
    'ETD BEI',
    'ETA BEE',
    'Total PO',
    'Start Plan',
    'Start Act',
    'Finish Plan',
    'Finish Act',
    'Sent to BEI MKT',
    'STATUS',
    'ENG COMMENT',
    'BEE COMMENT',
    'MKT COMMENT',
  ];

  const escapeCsv = (val: unknown): string => {
    const s = String(val ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [
    headers.map(escapeCsv).join(','),
    ...records.map((r) =>
      [
        r.no,
        r.source,
        r.plant,
        r.old_assy,
        r.new_assy,
        r.model,
        r.customer,
        r.cct ?? '',
        r.pic,
        r.volume,
        r.request_type,
        r.change_type,
        r.rfq_no,
        r.dwg_received ?? '',
        r.order_date ?? '',
        r.etd_bei ?? '',
        r.eta_bee ?? '',
        r.total_po ?? '',
        r.start_plan ?? '',
        r.start_act ?? '',
        r.finish_plan ?? '',
        r.finish_act ?? '',
        r.sent_to_mkt ?? '',
        r.status,
        r.eng_comment,
        r.bee_comment,
        r.mkt_comment,
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Compress an image File/Blob into a JPEG dataUrl <= 250,000 chars for Firestore projectPhotos. */
export async function compressImageToDataUrl(file: Blob, maxBytesLen = 240000): Promise<string> {
  const bitmapUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca gambar'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format gambar tidak valid'));
    el.src = bitmapUrl;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia');

  let scale = Math.min(1, 1400 / Math.max(img.width, img.height));
  let quality = 0.8;
  let result = '';

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const w = Math.max(320, Math.round(img.width * scale));
    const h = Math.max(240, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    result = canvas.toDataURL('image/jpeg', quality);
    if (result.length <= maxBytesLen) return result;
    quality = Math.max(0.4, quality - 0.1);
    scale *= 0.8;
  }

  if (result.length > maxBytesLen) {
    throw new Error('Ukuran gambar terlalu besar setelah kompresi');
  }
  return result;
}

export function extractGoogleSheetInfo(rawUrl: string): { id: string; gid: string } | null {
  const mId = rawUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!mId) return null;
  const mGid = rawUrl.match(/[#&?]gid=(\d+)/);
  return { id: mId[1], gid: mGid ? mGid[1] : '0' };
}
