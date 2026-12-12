export type IndustryKey = 'industrial' | 'coal' | 'chemical' | 'grid';

export type HazardLevel = 'major' | 'general';

export type ReportStatus =
  | 'draft'
  | 'pending_review'
  | 'investigating'
  | 'rectifying'
  | 'pending_recheck'
  | 'overdue'
  | 'closed';

export type ReportSource = 'mobile' | 'pc';

export interface BoundingBox {
  id: number;
  label: string;
  x: number; // %
  y: number; // %
  w: number; // %
  h: number; // %
}

export interface HazardItem {
  id: string;
  index: number;
  title: string;
  level: HazardLevel;
  selected: boolean;
  description: string;
  lawCitation: string;
  lawCode: string;
  lawFullText: string;
  judgmentBasis?: string;
  rectificationAdvice: string;
  deadline: string;
  knowledgeId: string;
  pitfalls: string[];
  similarCases: string[];
}

export interface TimelineEvent {
  time: string;
  text: string;
  done: boolean;
  active?: boolean;
}

export interface HazardReport {
  id: string;
  source: ReportSource;
  industry: IndustryKey;
  industryLabel: string;
  enterpriseId: string;
  enterpriseName: string;
  workshop: string;
  gpsLocation: string;
  department: string;
  gridName: string;
  inspectorName: string;
  enterpriseContact: string;
  createdAt: string;
  status: ReportStatus;
  countdownText: string;
  noticeSigned: boolean;
  noticePdfGenerated: boolean;
  pcExpertNote?: string;
  beforePhoto: string;
  detailPhoto?: string;
  afterPhoto?: string;
  afterChecked?: boolean;
  hazards: HazardItem[];
  timeline: TimelineEvent[];
}

export interface OfflineDraft {
  id: string;
  enterpriseName: string;
  workshop: string;
  industry: IndustryKey;
  hazardSummary: string;
  photoCount: number;
  savedAt: string;
  gpsLocation: string;
}

export interface EnterpriseCell {
  month: string;
  actualOutput: number;
  purchasedCoal: number;
  ratedMonthly: number;
  ratio: string;
  coord: string;
  status: 'normal' | 'overlimit' | 'warning';
}

export interface EnterpriseArchive {
  id: string;
  name: string;
  industry: IndustryKey;
  industryLabel: string;
  address: string;
  contact: string;
  gridName: string;
  department: string;
  historyCount90d: number;
  mcpConnected: boolean;
  archiveCode: string;
  ratedCapacity?: string;
  riskLevel: '高风险' | '中风险' | '低风险';
  cells?: EnterpriseCell[];
}

export interface KnowledgeArticle {
  id: string;
  code: string;
  title: string;
  industry: IndustryKey;
  industryLabel: string;
  isMajorRedline: boolean;
  authority: string;
  effectiveStatus: string;
  summary: string;
  lawOriginal: string;
  judgmentLogic: string[];
  typicalCases: { title: string; summary: string; penalty: string }[];
  pitfalls: string[];
  inspectionSteps: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  time: string;
  content: string;
  tableData?: {
    title: string;
    subtitle: string;
    columns: string[];
    rows: { cells: string[]; highlight?: boolean }[];
  };
  checklist?: { id: string; text: string; checked: boolean }[];
}

export type AppPlatform = 'mobile' | 'pc';

export type MobileRoute =
  | 'home'
  | 'analysis'
  | 'submit'
  | 'success'
  | 'ledger'
  | 'recheck'
  | 'knowledge'
  | 'profile';

export type PcRoute =
  | 'new_check'
  | 'workbench'
  | 'ledger'
  | 'enterprise'
  | 'knowledge'
  | 'knowledge_detail';
