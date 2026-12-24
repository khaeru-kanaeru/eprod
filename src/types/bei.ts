export type BeiRole =
  | 'manager'
  | 'admin'
  | 'npd'
  | 'eng_production'
  | 'eng_breakdown'
  | 'eng_marketing';

export type LicenseSlotKey =
  | 'manager'
  | 'admin'
  | 'npd'
  | 'eng_breakdown'
  | 'eng_marketing'
  | 'prod_joint_drawing'
  | 'prod_housing_drawing'
  | 'prod_layout_jig'
  | 'prod_js_acc'
  | 'prod_drawing_visual'
  | 'prod_js_finishing';

export type WorkspaceAccountNames = Record<LicenseSlotKey, string>;

export type EngProdSectionId =
  | 'Joint Drawing'
  | 'Housing Drawing'
  | 'Layout Jig'
  | 'J/S Acc'
  | 'Drawing Visual'
  | 'J/S Finishing';

export const ENG_PROD_SECTIONS: readonly EngProdSectionId[] = [
  'Joint Drawing',
  'Housing Drawing',
  'Layout Jig',
  'J/S Acc',
  'Drawing Visual',
  'J/S Finishing',
] as const;

export type PlantCode = 'HE-EXP' | 'HE-DOM';
export type RequestType = 'RFP' | 'RFQ';
export type ChangeType = 'New' | 'Modif' | '-';
export type ProjectStatus = 'open' | 'in_progress' | 'close_breakdown' | 'sent_to_mkt' | 'close';
export type SectionStatus = 'open' | 'close';

export interface SectionProgressEntry {
  status: SectionStatus;
  remarks: string;
  photoIds: string[];
  closedBy: string;
  closedAtMs: number | null;
  updatedAtMs: number | null;
  startPlanDate?: string;
}

export type EngProdSectionsMap = Record<EngProdSectionId, SectionProgressEntry>;

export interface BeiWorkspace {
  id: string;
  name: string;
  managerCode: string;
  adminCode: string;
  npdCode: string;
  engBreakdownCode: string;
  engMarketingCode: string;
  prodJointDrawingCode: string;
  prodHousingDrawingCode: string;
  prodLayoutJigCode: string;
  prodJsAccCode: string;
  prodDrawingVisualCode: string;
  prodJsFinishingCode: string;
  accountNames: WorkspaceAccountNames;
  updatedByCode?: string;
  nextNo: number;
}

export interface BeiCredential {
  code: string;
  workspaceId: string;
  role: BeiRole;
  sectionId: EngProdSectionId | '';
  slotKey?: LicenseSlotKey | '';
  displayName: string;
  workspaceName: string;
  active?: boolean;
  licenseId?: string;
}

export interface BeiLicenseRecord {
  id: string;
  workspaceId: string;
  code: string;
  displayName: string;
  role: BeiRole;
  sectionId: EngProdSectionId | '';
  slotKey: LicenseSlotKey | '';
  active: boolean;
  isCore: boolean;
  actorCode: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface BeiSession {
  code: string;
  workspaceId: string;
  workspaceName: string;
  role: BeiRole;
  sectionId: EngProdSectionId | '';
  slotKey?: LicenseSlotKey | '';
  displayName: string;
  licenseId?: string;
}

export interface ProjectRecord {
  id: string;
  workspaceId: string;
  no: number;
  plant: PlantCode;
  oldAssy: string;
  newAssy: string;
  model: string;
  customer: string;
  cct: number;
  pic: string;
  volume: string;
  requestType: RequestType;
  changeType: ChangeType;
  rfqNo: string;
  dwgReceived: string;
  orderDate: string;
  etdBei: string;
  etaBee: string;
  totalPo: number;
  status: ProjectStatus;
  engProdSections: EngProdSectionsMap;
  bdStartPlan: string;
  bdStartAct: string;
  bdFinishPlan: string;
  bdFinishAct: string;
  engComment: string;
  beeComment: string;
  breakdownClosedBy: string;
  breakdownClosedAtMs: number | null;
  sentToMktDate: string;
  sentToMktAtMs: number | null;
  mktClosedBy: string;
  mktComment: string;
  actorCode: string;
  createdByUid: string;
  reportedAtMs: number;
  isDeleted: boolean;
  deletedAtMs: number | null;
}

export interface NpdProjectInput {
  plant: PlantCode;
  oldAssy: string;
  newAssy: string;
  model: string;
  customer: string;
  cct: number;
  pic: string;
  volume: string;
  requestType: RequestType;
  changeType: ChangeType;
  rfqNo: string;
  dwgReceived: string;
  orderDate: string;
  etdBei: string;
  etaBee: string;
  totalPo: number;
}

export interface BreakdownInput {
  bdStartPlan: string;
  bdStartAct: string;
  bdFinishPlan: string;
  bdFinishAct: string;
  engComment: string;
  beeComment: string;
  sectionStartPlans?: Partial<Record<EngProdSectionId, string>>;
}

export interface ProjectPhoto {
  id: string;
  workspaceId: string;
  projectId: string;
  sectionId: EngProdSectionId;
  dataUrl: string;
  caption: string;
  actorCode: string;
  uploadedByUid: string;
}

export interface DashboardRecord {
  no: number | string;
  plant: string;
  old_assy: string;
  new_assy: string;
  model: string;
  customer: string;
  cct: number | null;
  pic: string;
  volume: string;
  request_type: string;
  change_type: string;
  rfq_no: string;
  dwg_received: string | null;
  dwg_received_invalid: boolean;
  order_date: string | null;
  order_month: string | null;
  etd_bei: string | null;
  eta_bee: string | null;
  total_po: number | null;
  start_plan: string | null;
  start_act: string | null;
  finish_plan: string | null;
  finish_act: string | null;
  sent_to_mkt: string | null;
  status: string;
  eng_comment: string;
  bee_comment: string;
  mkt_comment: string;
  lead_time_days: number | null;
  ontime_breakdown: boolean | null;
  aging_days: number | null;
  source: 'csv' | 'live' | 'sheet';
}

export interface MonthlyLoadingItem {
  month: string;
  assy: number | null;
  loading: number | null;
  capacity: number;
}

export interface WeeklyLoadingItem {
  month: string;
  week: string;
  capacity: number;
  loading: number | null;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export interface LightboxState {
  src: string;
  caption: string;
}
