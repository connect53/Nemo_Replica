export type ActiveQcStage = 'Step1 QC' | 'Step2 QC' | 'Edit_QC';
export type QcTab = ActiveQcStage | 'Completed';
export type AppScreen = 'login' | 'inbox' | 'workspace';

export const USER_ROLES = [
  'Trainee',
  'Trainer',
  'Manager',
  'Team Lead',
  'Admin',
  'SME',
  'QA',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

export interface EmpDirectoryRecord extends AuthUser {
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthBootstrapStatus {
  bootstrapRequired: boolean;
  supabaseConfigured: boolean;
  envAdminConfigured: boolean;
}

export function canUploadDataAndBatch(role: UserRole): boolean {
  return role === 'Admin' || role === 'Trainer' || role === 'Manager' || role === 'Team Lead';
}

export function canViewDiffReport(role: UserRole): boolean {
  return role !== 'Trainee';
}

export function canViewEmployeeDirectory(role: UserRole): boolean {
  return role !== 'Trainee';
}

export function canManageAllEmployees(role: UserRole): boolean {
  return role === 'Admin';
}

export function canManageTraineeAccounts(role: UserRole): boolean {
  return role === 'Admin' || role === 'Trainer';
}

export const ACTIVE_QC_STAGES: ActiveQcStage[] = ['Step1 QC', 'Step2 QC', 'Edit_QC'];

export const INBOX_TAGS = [
  'None',
  'P0',
  'P1',
  'P2',
  'Blank',
  'Brand_Approval',
  'Errord',
  'Launch_Issue',
  'Data_Clarification',
  'Path_Clarification',
  'Image_Issue',
] as const;

export const AUTO_ASSIGNMENT_GROUPS = [
  'None',
  'BERG_dedup',
  'BERG_all',
  'BERG_autoqc_LS',
  'BERG_autoqc_P2',
  'BERG_autoqc',
  'BERG_cc',
  'BERG_deltaedit',
  'BERG_shopsy',
  'BERG_shopsycc',
  'BERG_shopsyccctc',
] as const;

export const PRIORITY_OPTIONS = ['P0', 'P1', 'P2', 'All'] as const;

export type AttributeCategory = 'ID' | 'MND' | 'GTH' | 'Info' | 'Image';

export interface SeedColumn {
  key: string;
  name: string;
  category: AttributeCategory;
  rawCategory: string;
  editable: boolean;
  isImage: boolean;
  isComments?: boolean;
}

export function makeFailureScopeKey(step: ActiveQcStage, guidelineTitle: string): string {
  return `${step}::${guidelineTitle}`;
}

export function parseFailureScopeKey(scopeKey: string): {
  step: string;
  guidelineTitle: string;
} {
  const sepIdx = scopeKey.indexOf('::');
  if (sepIdx === -1) return { step: 'Step1 QC', guidelineTitle: scopeKey };
  return {
    step: scopeKey.slice(0, sepIdx),
    guidelineTitle: scopeKey.slice(sepIdx + 2),
  };
}

export type MlFlagStatus =
  | 'ML Flagged'
  | 'False Positive Cleared'
  | 'Confirmed Failed'
  | 'Edited'
  | 'Manual Failed'
  | 'None';

export function formatDurationHms(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export interface SeedBatchOptions {
  listingsPerTask: number | 'ALL';
  groupByVertical: boolean;
}

export interface ProductRecord {
  id: string; // product_id
  taskId: string; // links product to an InboxTask
  requestId: string;
  fsn: string;
  sellerId: string;
  feedId: string;
  namespace: string;
  type: string;
  vertical: string;
  tags: string;
  priority?: 'P0' | 'P1' | 'P2';
  assignmentGroup?: string;
  completed: boolean;
  lastStep: ActiveQcStage;
  originalValues: Record<string, string>;
  savedValues: Record<string, string>;
  currentValues: Record<string, string>;
  /** Map of `${step}::${guidelineTitle}` -> Record<columnKey, boolean> */
  failuresByScope: Record<string, Record<string, boolean>>;
  savedFailuresByScope: Record<string, Record<string, boolean>>;
  /** Immutable map of ML pre-flagged cells `${step}::${guidelineTitle}` -> Record<columnKey, boolean> */
  mlFlagsByScope: Record<string, Record<string, boolean>>;
  /** Active Processing Time in seconds spent on this product */
  aptSeconds: number;
  submittedAt?: string;
  submittedFailedGuideline?: string;
}

export interface InboxTask {
  id: string;
  feedId: string;
  priority: 'P0' | 'P1' | 'P2';
  type: string;
  listingSize: number;
  tenant: string;
  group: string;
  tag: string;
  verticalSummary: string;
  defaultStage: ActiveQcStage;
}

export interface GuidelineRule {
  id?: number;
  vertical: string;
  verticalKey: string;
  step: string; // 'Step1' | 'Step2' | 'Edit_QC' | 'All'
  guideline_title: string;
  guideline_description: string;
}

export interface GuidelinesMetadata {
  fileName: string;
  totalCount: number;
  verticalsCount: number;
  uploadedAt: string;
}

export interface CellChange {
  productId: string;
  columnKey: string;
  previousValue: string;
  nextValue: string;
}

export interface FailChange {
  productId: string;
  scopeKey: string;
  columnKey: string;
  previousFailed: boolean;
  nextFailed: boolean;
}

export interface HistoryBatch {
  label: string;
  changes: CellChange[];
  failChanges?: FailChange[];
}

export interface ImagePreviewState {
  productId: string;
  images: { label: string; url: string }[];
  activeIndex: number;
}

export interface PopoutCellState {
  productId: string;
  column: SeedColumn;
}
