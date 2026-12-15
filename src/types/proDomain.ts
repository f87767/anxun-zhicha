/**
 * Extended domain types for:
 * 1. Multi-industry specialty catalog (7 sectors, 8 industrial sub-sectors, 20 productized methods)
 * 2. Role-based collaborative judgment (Model / Rule / Field / Engineer / EHS Lead / Executive / Regulatory demo)
 * 3. Heterogeneous professional analysis tools (JSA, Bowtie, HAZOP, FMEA, LOTO, Control Comparison)
 * 4. Enterprise Hazard Map (Spatial / System Topology / Specialty Coverage Matrix) & Enterprise Governance Programs
 */

import type { IndustryKey } from '../types';

export type ProIndustryDomainId = IndustryKey;

export type DemoRoleKey =
  | 'inspector'
  | 'team_leader'
  | 'safety_officer'
  | 'engineer'
  | 'ehs_lead'
  | 'executive'
  | 'regulatory_demo';

export interface DemoRoleProfile {
  key: DemoRoleKey;
  label: string;
  shortLabel: string;
  focusSummary: string;
  primaryActionHint: string;
  defaultDepth: 'field' | 'operational' | 'technical' | 'enterprise' | 'restricted';
}

export type JudgmentSourceType =
  | 'system_rule'
  | 'ai_suggestion'
  | 'field_confirmed'
  | 'pro_conclusion'
  | 'mgmt_decision';

export interface LightweightJudgmentCard {
  id: string;
  conclusion: string;
  source: JudgmentSourceType;
  keyBasisOrGap: string;
  ownerRole: string;
  nextAction: string;
  /** Expanded details (on-demand) */
  facts: string[];
  assumptions: string[];
  applicableConditions: string[];
  methodUsed: string;
  referencedMaterials: string[];
  uncertainties: string[];
  judgedAt: string;
  reviewerNote?: string;
}

export type ProToolKey =
  | 'jsa'
  | 'bowtie'
  | 'hazop'
  | 'fmea'
  | 'loto'
  | 'control_compare';

export interface ProMethodOverviewItem {
  id: string;
  seq: number;
  productName: string;
  methodologyName: string;
  interactiveToolKey?: ProToolKey;
  uiForm: string;
  primaryOutput: string;
  applicableIndustries: string[];
  typicalUsers: string[];
  requiredInputs: string[];
  nextActions: string[];
  caveatNote?: string;
}

export interface IndustrySpecialtyItem {
  id: string;
  name: string;
  checkThemes: string[];
  typicalObjects: string[];
  requiredMaterials: string[];
  recommendedMethods: string[];
  expectedOutput: string;
  applicable?: boolean;
}

export interface IndustryScenarioCard {
  id: string;
  domainId: ProIndustryDomainId;
  subSectorId: string;
  specialtyId: string;
  title: string;
  whatToCheck: string;
  requiredInputs: string[];
  recommendedTools: ProToolKey[];
  expectedOutput: string;
  ownerRole: string;
  mapEntryHint: string;
  /** Links to deep interactive demo workbench scenario if available */
  deepScenarioId?: string;
  quickQueryPrompt: string;
}

export interface IndustrySubSector {
  id: string;
  label: string;
  description: string;
  specialties: IndustrySpecialtyItem[];
  crossTopics: string[];
  representativeFunctions: string[];
  mapFeatureNote: string;
  scenarios: IndustryScenarioCard[];
}

export interface IndustryDomainCatalog {
  id: ProIndustryDomainId;
  label: string;
  subSectorPrompt: string;
  subSectors: IndustrySubSector[];
  globalCrossTopics: string[];
}

/* ---------- Heterogeneous Analysis Tool Structures ---------- */

export interface JsaStepRow {
  id: string;
  stepNo: number;
  stepName: string;
  personnelAndTools: string;
  hazard: string;
  existingControls: string;
  gapStatus: 'verified' | 'gap' | 'pending';
  gapNote: string;
  checkedForTask: boolean;
}

export interface BowtieControlNode {
  id: string;
  side: 'prevention' | 'mitigation';
  branchTitle: string;
  controlName: string;
  isKeyControl: boolean;
  performanceRequirement: string;
  ownerRole: string;
  verificationMethod: string;
  evidenceSummary: string;
  status: 'effective' | 'failed' | 'pending_verify' | 'not_applicable';
  linkedItemId?: string;
}

export interface BowtieData {
  hazardSource: string;
  topEvent: string;
  causes: string[];
  consequences: string[];
  controls: BowtieControlNode[];
}

export interface HazopRow {
  id: string;
  nodeName: string;
  designIntent: string;
  parameterGuideword: string;
  deviation: string;
  possibleCauses: string;
  consequences: string;
  existingSafeguards: string;
  materialGapOrAction: string;
  needsEngineeringReview: boolean;
}

export interface FmeaRow {
  id: string;
  functionName: string;
  component: string;
  failureMode: string;
  localAndSystemEffect: string;
  detectionMethod: string;
  currentCondition: string;
  recommendedAction: string;
  dataStatus: 'verified' | 'missing_runtime_data';
}

export interface LotoPointRow {
  id: string;
  energyType: '电能' | '气源/气压' | '机械势能' | '热能/介质' | '化学介质';
  boundaryEquipment: string;
  isolationPoint: string;
  lockTagVerifyMethod: string;
  correspondingStep: string;
  status: 'confirmed' | 'unconfirmed' | 'gap';
  note: string;
}

export interface ControlOptionRow {
  id: string;
  hierarchyLevel: '消除 / 替代' | '工程控制' | '管理控制' | '个体防护';
  optionTitle: string;
  applicableCondition: string;
  implementationConstraint: string;
  verificationRequirement: string;
  residualRiskNote: string;
  recommended: boolean;
}

export interface DeepSceneWorkbench {
  id: string;
  enterpriseId: string;
  enterpriseMapId: string;
  enterpriseName: string;
  domainId: ProIndustryDomainId;
  domainLabel: string;
  subSectorLabel: string;
  objectPath: string;
  operatingCondition: string;
  alternateConditionLabel?: string;
  alternateConditionNote?: string;
  linkedCaseId?: string;
  isDemoShowcase?: boolean;
  summaryFinding: string;
  recommendedTools: ProToolKey[];
  allApplicableTools: ProToolKey[];
  judgments: LightweightJudgmentCard[];
  supportBadges: {
    reviewSummary: string;
    enterpriseFitSummary: string;
    evidenceStatusSummary: string;
    maintenanceSummary: string;
  };
  roleSpecificGuidance: Record<DemoRoleKey, { headline: string; primaryAction: string }>;
  similarCaseComparison: {
    caseTitle: string;
    similarities: string[];
    differences: string[];
    extraChecksToAdd: string[];
    disclaimer: string;
  };
  citationRefs: { snapshot: string; ref: string; title: string; versionLabel: string }[];
  jsaSteps?: JsaStepRow[];
  bowtie?: BowtieData;
  hazopRows?: HazopRow[];
  fmeaRows?: FmeaRow[];
  lotoPoints?: LotoPointRow[];
  controlOptions?: ControlOptionRow[];
}

/* ---------- Enterprise Hazard Map (3 Linked Views) & Governance Program ---------- */

export type MapSubView = 'spatial' | 'topology' | 'matrix';

export type MapLayerKey =
  | 'confirmed_hazards'
  | 'pending_clues'
  | 'active_work'
  | 'key_controls'
  | 'overdue'
  | 'uncovered';

export type MatrixCellStatus =
  | 'checked_clean'
  | 'confirmed_hazard'
  | 'pending_verify'
  | 'rectifying'
  | 'expired_material'
  | 'uncovered'
  | 'not_applicable';

export interface SpatialZoneNode {
  id: string;
  name: string;
  zoneType: 'workshop' | 'mine_face' | 'process_unit' | 'substation' | 'building_stage' | 'utility';
  x: number; // percentage 0-100
  y: number;
  w: number;
  h: number;
  confirmedHazardCount: number;
  majorHazardCount: number;
  pendingClueCount: number;
  activeWorkLabel?: string;
  keyControlIssueCount: number;
  /** Explicit flag indicating whether controls in this zone have verified baseline records (never treat 0 issues as "verified healthy" if false!) */
  hasControlVerificationRecord?: boolean;
  overdueCount: number;
  isUncovered?: boolean;
  uncoveredReason?: string;
  affectedByConditionChange?: boolean;
  linkedSceneId?: string;
  linkedCaseIds: string[];
  linkedItemIds: string[];
  stageFilter?: string[]; // for construction stage switching
}

export interface SystemTopologyNode {
  id: string;
  label: string;
  nodeKind: 'shared_system' | 'workstation' | 'key_control' | 'hazard_item';
  x: number; // SVG 0-800 coordinate
  y: number; // SVG 0-360 coordinate
  status: 'normal' | 'warning' | 'critical' | 'pending' | 'unknown';
  summary: string;
  affectedAreas: string[];
  confirmedProblems: string[];
  pendingProblems: string[];
  affectedControls: string[];
  requiredSpecialties: string[];
  responsibleDepts: string[];
  linkedSceneId?: string;
  linkedItemIds: string[];
}

export interface SystemTopologyEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  relationType: 'archive_confirmed' | 'field_confirmed' | 'ai_suggested_pending' | 'rejected';
  isD02CommonCauseEdge?: boolean;
}

export interface CoverageMatrixCell {
  specialty: string;
  status: MatrixCellStatus;
  lastCheckedAt?: string;
  scopeSummary: string;
  materialNote: string;
  findingsSummary: string;
  linkedSceneId?: string;
}

export interface CoverageMatrixRow {
  rowId: string;
  areaOrSystem: string;
  cells: CoverageMatrixCell[];
}

export interface EnterpriseInsightItem {
  id: string;
  category:
    | 'confirmed_priority'
    | 'pending_high_impact'
    | 'shared_system'
    | 'control_failure'
    | 'repeat_issue'
    | 'overlap_work'
    | 'coverage_gap'
    | 'mgmt_coordination';
  categoryLabel: string;
  title: string;
  source: JudgmentSourceType;
  scope: string;
  areas: string[];
  specialties: string[];
  facts: string[];
  pendingConfirmations: string[];
  analysisVersion: string;
  linkedSceneId?: string;
  linkedProgramId?: string;
  /** Exact traceable item IDs for this specific insight (P1-08: never grab unrelated items!) */
  traceableItemIds?: string[];
  isD02Related?: boolean;
}

export interface EnterpriseMapProfile {
  id: string;
  /** Exact binding to EnterpriseArchive.id */
  enterpriseId: string;
  enterpriseName: string;
  domainId: ProIndustryDomainId;
  industryLabel: string;
  mapKindLabel: string;
  coordinateDisclaimer: string;
  knownObjectCountLabel: string;
  stages?: string[];
  defaultStage?: string;
  spatialZones: SpatialZoneNode[];
  topologyNodes: SystemTopologyNode[];
  topologyEdges: SystemTopologyEdge[];
  matrixSpecialties: string[];
  matrixRows: CoverageMatrixRow[];
  insights: EnterpriseInsightItem[];
}

export interface EnterpriseProgramTask {
  id: string;
  dept: string;
  owner: string;
  measure: string;
  dueDate: string;
  status: 'pending' | 'in_progress' | 'verified';
  verificationEvidence: string;
}

export interface MgmtDecisionEntry {
  id: string;
  decider: string;
  decisionText: string;
  decidedAt: string;
  note: string;
}

export interface EnterpriseGovernanceProgram {
  id: string;
  enterpriseId: string;
  enterpriseMapId: string;
  enterpriseName: string;
  linkedSceneId?: string;
  sourceRelationKey?: string;
  title: string;
  triggerType: '共用系统缺陷' | '反复发生问题' | '跨部门专项治理';
  triggerBasis: string;
  status: 'active' | 'verifying' | 'closed' | 'cancelled_by_rejection';
  linkedOriginalItemIds: string[]; // Direct links to existing items — NEVER duplicate or delete!
  /** Derived dynamically from live cases via selectors; kept optional only for legacy compatibility */
  linkedItemSummaries?: { itemId: string; area: string; title: string; recheckStatus: string }[];
  majorHazardIndependentNote: string;
  tasks: EnterpriseProgramTask[];
  mgmtDecisionRecord: {
    decider: string;
    decisionText: string;
    decidedAt: string;
    note: string;
  };
  mgmtDecisionHistory?: MgmtDecisionEntry[];
}

/* ---------- Persisted Professional Analysis, Condition Versions, Common-Cause & Artifacts ---------- */

export interface ConditionVersionRecord {
  sceneId: string;
  enterpriseId: string;
  version: number;
  versionLabel: string; // e.g. 'v1' | 'v2'
  activeConditionLabel: string;
  isChangedFromBaseline: boolean;
  changedAt?: string;
  changedBy?: string;
  changeReason?: string;
  history: {
    versionLabel: string;
    changedAt: string;
    changedBy: string;
    summary: string;
  }[];
}

export interface CommonCauseDecisionRecord {
  relationKey: string; // e.g. 'rel-huasheng-d02'
  enterpriseId: string;
  state: 'ai_pending' | 'confirmed' | 'rejected';
  actorName: string;
  actorRole: string;
  evidenceSummary: string;
  conclusionNote: string;
  decidedAt: string;
  history: {
    id: string;
    state: 'ai_pending' | 'confirmed' | 'rejected';
    actorName: string;
    evidenceSummary: string;
    conclusionNote: string;
    decidedAt: string;
  }[];
}

export interface SavedAnalysisRecord {
  id: string;
  dataOrigin?: 'demo' | 'live';
  sceneId: string;
  enterpriseId: string;
  caseId?: string;
  itemId?: string;
  toolKey: ProToolKey;
  title: string;
  conditionVersion: string;
  staleByConditionChange: boolean;
  savedAt: string;
  savedBy: string;
  summaryNote: string;
  /** Tool-specific persisted payload */
  bowtieControlOverrides?: Record<
    string,
    {
      status: BowtieControlNode['status'];
      verifier: string;
      verifiedAt: string;
      evidenceNote: string;
    }
  >;
  jsaSteps?: JsaStepRow[];
  hazopRows?: HazopRow[];
  fmeaRows?: FmeaRow[];
  lotoChecks?: Record<
    string,
    {
      status: LotoPointRow['status'];
      verifier: string;
      verifiedAt: string;
      fieldNote: string;
    }
  >;
  adoptedControlOption?: {
    optionId: string;
    optionTitle: string;
    stage: 'recommended' | 'adopted' | 'linked_to_rectification' | 'verified';
    ownerName: string;
    dueDate: string;
    note: string;
    linkedCaseId?: string;
  };
}

export interface GeneratedArtifactRecord {
  id: string;
  dataOrigin?: 'demo' | 'live';
  fileName: string;
  format: 'csv' | 'md' | 'json' | 'txt' | 'xlsx' | 'docx';
  mimeType: string;
  content: string; // Real generated text payload for client-side download/preview OR server download URL
  downloadUrl?: string;
  taskId?: string;
  sceneId?: string;
  enterpriseId?: string;
  caseId?: string;
  createdAt: string;
  createdBy: string;
  version: number;
  availabilityStatus: 'ready_local' | 'ready_remote' | 'failed';
  errorNote?: string;
  verificationState: {
    systemReadable: boolean;
    modelChecked: boolean;
    humanConfirmed: boolean;
    humanConfirmedBy?: string;
    humanConfirmedAt?: string;
  };
  sourceSummary: string;
}

export interface MapNavigationContext {
  activeEnterpriseMapId: string;
  mapSubView: MapSubView;
  mapLayer: MapLayerKey;
  selectedStage: string;
  selectedZoneId: string;
  selectedTopoNodeId: string;
  selectedMatrixCellKey: string | null;
}
