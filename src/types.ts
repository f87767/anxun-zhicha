export type AppPlatform = 'mobile' | 'pc';

/** Unified 7-domain industry & venue code across Query, Catalog, Intake, Workbench, Ledger, and Enterprise Map */
export type IndustryKey =
  | 'industrial'
  | 'coal'
  | 'chemical'
  | 'power'
  | 'construction'
  | 'non_coal_mine'
  | 'venue_special';

export type RuntimeServiceMode = 'demo' | 'live';

/** Full business context carried from Catalog -> Query / Intake / Workbench without losing sub-sector or stage */
export interface ActiveScenarioContext {
  domainId: IndustryKey;
  domainLabel: string;
  subSectorId?: string;
  subSectorLabel?: string;
  specialtyId?: string;
  specialtyName?: string;
  scenarioId?: string;
  scenarioTitle?: string;
  constructionStage?: string;
  enterpriseId?: string;
  objectId?: string;
  isDemoScenario?: boolean;
}

/** Explicit business subject — enterprise internal inspection is default; regulatory is explicit demo scenario */
export type BusinessSubjectMode = 'enterprise_internal' | 'regulatory_inspection';

export type QueryCategory = 'law' | 'method' | 'photo' | 'enterprise_fact';

export type KnowledgeEntryKind =
  | 'legal_requirement'
  | 'major_criterion'
  | 'illustrative_case'
  | 'enterprise_policy'
  | 'enterprise_fact';

export type EvidenceType = 'photo' | 'ledger_record' | 'document' | 'manual_note';

export interface EvidenceRef {
  id: string;
  type: EvidenceType;
  label: string;
  url?: string;
  capturedAt: string;
  isDemoSample: boolean;
  isCustomUpload?: boolean;
  sourceNote: string;
}

export interface ItemEvidenceLink {
  evidenceId: string;
  provesWhat: string;
}

/** Knowledge Engine Read-Only API Contract (POST /api/v1/search & /api/v1/search/detail) */
export interface KnowledgeSearchRequest {
  query: string;
  limit?: number;
}

export interface KnowledgeSearchCandidate {
  ref: string;
  code: string;
  title: string;
  kind: KnowledgeEntryKind;
  industry: IndustryKey;
  industryLabel: string;
  authority: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  versionLabel: string;
  excerpt: string;
}

export interface KnowledgeSearchResponse {
  snapshot: string;
  issuedAt: string;
  isSimulated: boolean;
  candidates: KnowledgeSearchCandidate[];
}

export interface KnowledgeDetailRequest {
  snapshot: string;
  ref: string;
}

export interface KnowledgeDetailResponse {
  snapshot: string;
  ref: string;
  code: string;
  title: string;
  kind: KnowledgeEntryKind;
  industry: IndustryKey;
  industryLabel: string;
  authority: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  versionLabel: string;
  applicableScope: string;
  originalLocation: string;
  originalText: string;
  majorCriterionSummary?: string;
  inspectionMethods: string[];
  pitfalls: string[];
  illustrativeCases: {
    title: string;
    note: string;
    disclaimer: string;
  }[];
  rectificationGuidance: string;
  recheckGuidance: string;
  sourceUrl?: string;
}

/** Fact vs Inference vs Hypothesis separation for Query results (P0-03 FIX) */
export interface FactStatement {
  id: string;
  text: string;
  kind:
    | 'verified_fact'
    | 'visible_fact'
    | 'system_inference'
    | 'enterprise_policy'
    | 'user_prompt'
    | 'user_hypothesis';
  sourceLabel: string;
}

export interface QueryCandidateFinding {
  id: string;
  title: string;
  proposedLevel: 'undetermined' | 'general' | 'major';
  visibleFacts: string[];
  missingConditions: string[];
  boundRef: {
    snapshot: string;
    ref: string;
    code: string;
    title: string;
    kind: KnowledgeEntryKind;
    versionLabel: string;
  } | null;
  evidenceId?: string;
  provesWhat?: string;
  rectificationHint: string;
  recheckMode: 'photo_field' | 'record_audit';
}

export interface PreCheckListItem {
  id: string;
  category: '现场核查项' | '台账资料项';
  text: string;
  checked: boolean;
  /** Explicitly never counted as confirmed hazard */
  isPreCheckOnly: true;
}

export interface CoalWindowInput {
  mineType: 'underground' | 'opencast';
  queryDate: string; // YYYY-MM-DD, e.g., '2026-10-15' or '2025-04-10'
  ratedAnnualCapacity: number; // 万吨, e.g., 300
  augOutput: number | null;
  sepOutput: number | null;
  octOutput: number | null;
  caliberVerified: boolean;
  capacityUnchanged: boolean;
}

export interface CoalWindowEvaluation {
  applicableRuleVersion: 'order_21_2026' | 'order_4_2020' | 'not_applicable_opencast';
  ruleTitle: string;
  effectiveDate: string;
  windowLabel: string;
  thresholdValue: number | null;
  thresholdFormula: string;
  totalValue: number | null;
  status: 'missing_data' | 'within_threshold' | 'at_threshold' | 'exceeds_threshold' | 'rule_not_applicable';
  conclusion: string;
  scopeBoundaryNote: string;
  calculationSteps: string[];
  missingFacts: string[];
  dataSources: string[];
}

export type DynamicFollowUpFormType = 'coal_window' | 'dust_criterion' | 'generic_facts';

export interface DustCriterionInput {
  isExplosiveDustSite: 'unknown' | 'yes' | 'no';
  dustCollectorType:
    | 'unknown'
    | 'dry_no_explosion_control'
    | 'dry_with_control'
    | 'wet'
    | 'positive_pressure_no_spark';
  sharedAcrossIncompatibleDusts: 'unknown' | 'yes' | 'no';
  dustCleaningRecordOk: 'unknown' | 'yes' | 'no';
}

export interface DustCriterionEvaluation {
  status: 'missing_data' | 'triggers_major_review' | 'not_major_triggered';
  conclusion: string;
  calculationSteps: string[];
  missingFacts: string[];
  scopeBoundaryNote: string;
}

export interface ConsultationRecord {
  id: string; // QRY-20261212-001
  createdAt: string;
  dataOrigin?: 'demo' | 'live';
  liveServiceError?: string;
  category: QueryCategory;
  industry: IndustryKey;
  subSectorLabel?: string;
  specialtyName?: string;
  constructionStage?: string;
  queryText: string;
  queryDate: string;
  useEnterpriseArchive: boolean;
  enterpriseId: string | null;
  enterpriseLookupStatus: 'disabled' | 'matched' | 'not_found' | 'conflict';
  enterpriseLookupNote: string;
  sampleId?:
    | 'sample_exit_photo'
    | 'sample_coal_window'
    | 'sample_dust_criterion'
    | 'sample_dust_method'
    | 'sample_exit_law'
    | 'custom';
  evidenceRefs: EvidenceRef[];
  conciseAnswer: string;
  applicableScopeAndPeriod: string;
  citations: {
    snapshot: string;
    ref: string;
    code: string;
    title: string;
    kind: KnowledgeEntryKind;
    originalLocation: string;
    versionLabel: string;
    isFallbackNoBasis?: boolean;
  }[];
  knownFacts: FactStatement[];
  missingConditions: string[];
  inspectionMethods: string[];
  pitfalls: string[];
  illustrativeCases: { title: string; note: string }[];
  rectificationAndRecheckAdvice: string[];
  preCheckList: PreCheckListItem[];
  candidateFindings: QueryCandidateFinding[];
  dynamicFormType?: DynamicFollowUpFormType;
  dynamicFormTitle?: string;
  dynamicFormSubtitle?: string;
  coalEvaluation?: CoalWindowEvaluation;
  coalInput?: CoalWindowInput;
  dustEvaluation?: DustCriterionEvaluation;
  dustInput?: DustCriterionInput;
  genericSupplementNote?: string;
}

/** Intake Draft (B-stage pre-submission, NEVER counted in business statistics) */
export type IntakeEntryMode = 'confirmed' | 'suspected' | 'assisted';

export interface DraftItem {
  tempId: string;
  title: string;
  description: string;
  entryMode: IntakeEntryMode;
  adopted: boolean;
  excludedReason?: string;
  linkedExistingItemId?: string;
  zoneId?: string;
  /** Traceability for undoable assistant backfills (P0-03) */
  patchId?: string;
  patchSourceLabel?: string;
  /** Marked true once user manually edits this item so patch undo won't wipe manual edits */
  manuallyEditedAfterPatch?: boolean;
  /** For confirmed direct entry vs suspected/assisted */
  initialVerificationStatus: 'pending_verification' | 'confirmed';
  proposedSeverity: 'undetermined' | 'general' | 'major';
  verifiedFacts: string[];
  inferredHints: string[]; // Strictly separated from verified facts!
  missingConditions: string[];
  lawRef: {
    snapshot: string;
    ref: string;
    code: string;
    title: string;
    versionLabel: string;
  } | null;
  manualBasisText: string;
  confirmerName: string;
  findingSource: string;
  ownerName: string;
  rectificationRequirement: string;
  dueDate: string;
  recheckMode: 'photo_field' | 'record_audit';
  evidenceLinks: ItemEvidenceLink[];
}

export interface DraftPatchRecord {
  id: string;
  createdAt: string;
  sourceLabel: string;
  diffSummary: string;
  addedItemTempIds: string[];
  addedEvidenceIds: string[];
  undone?: boolean;
}

export interface IntakeDraft {
  id: string; // DFT-xxx
  clientDraftId: string; // Used for idempotent offline sync deduplication
  dataOrigin?: 'demo' | 'live';
  createdAt: string;
  updatedAt: string;
  entryMode: IntakeEntryMode;
  subjectMode: BusinessSubjectMode;
  industry: IndustryKey;
  subSectorLabel?: string;
  specialtyName?: string;
  constructionStage?: string;
  enterpriseId: string;
  enterpriseName: string;
  areaOrUnit: string;
  zoneId?: string;
  locationNote: string;
  inspectorName: string;
  responsibleContact: string;
  generateNotice: boolean;
  sourceConsultationId?: string;
  originalQueryText?: string;
  evidencePool: EvidenceRef[];
  items: DraftItem[];
  patchHistory?: DraftPatchRecord[];
}

/** Formal Inspection Case & Independent Item Lifecycle */
export type ItemVerificationStatus =
  | 'pending_verification'
  | 'needs_evidence'
  | 'confirmed'
  | 'excluded'
  | 'duplicate';

export type ItemSeverity = 'undetermined' | 'general' | 'major';

export type ItemGovernanceStatus =
  | 'not_applicable'
  | 'rectifying'
  | 'submitted_for_recheck'
  | 'recheck_passed'
  | 'returned';

export interface JudgmentChangeRecord {
  id: string;
  changedAt: string;
  actor: string;
  fromSeverity: ItemSeverity;
  toSeverity: ItemSeverity;
  fromVerification: ItemVerificationStatus;
  toVerification: ItemVerificationStatus;
  reason: string;
  newBasis: string;
}

export interface ItemDispositionRecord {
  id: string;
  time: string;
  actor: string;
  action: string;
  detail: string;
}

export interface InspectionItem {
  id: string; // ITM-20261212-001-1
  caseId: string;
  seq: number;
  title: string;
  description: string;
  findingSource: string;
  confirmerName?: string;

  /** Separate verification vs major hazard determination */
  verificationStatus: ItemVerificationStatus;
  severity: ItemSeverity;
  exclusionOrDuplicateReason?: string;
  duplicateOfItemId?: string;

  /** Strict fact vs inference vs gap */
  verifiedFacts: string[];
  inferredHints: string[];
  missingConditions: string[];

  /** Bound citation */
  lawRef: {
    snapshot: string;
    ref: string;
    code: string;
    title: string;
    versionLabel: string;
  } | null;
  manualBasisText?: string;

  /** Evidence references with per-item proof explanation */
  evidenceLinks: ItemEvidenceLink[];

  /** Governance / Rectification (active ONLY when verificationStatus === 'confirmed') */
  governanceStatus: ItemGovernanceStatus;
  ownerName: string;
  rectificationRequirement: string;
  dueDate: string; // YYYY-MM-DD
  notifiedAt?: string;
  signedAt?: string;
  rectificationSubmittedAt?: string;
  rectificationFeedback?: string;
  recheckMode: 'photo_field' | 'record_audit';
  recheckEvidence?: EvidenceRef;
  recheckPassedAt?: string;
  recheckNote?: string;

  /** Optional object & spatial/topology bindings for live Map <-> Ledger synchronization */
  zoneId?: string;
  systemNodeId?: string;
  specialtyName?: string;
  conditionVersion?: string;

  /** Audit trails */
  judgmentHistory: JudgmentChangeRecord[];
  dispositionLog: ItemDispositionRecord[];
}

export interface InspectionCase {
  id: string; // CHK-20261212-001
  dataOrigin?: 'demo' | 'live';
  sourceClientDraftId?: string;
  sourceConsultationId?: string;
  entryMode: IntakeEntryMode;
  subjectMode: BusinessSubjectMode;
  industry: IndustryKey;
  industryLabel: string;
  subSectorLabel?: string;
  specialtyName?: string;
  constructionStage?: string;
  enterpriseId: string;
  enterpriseName: string;
  areaOrUnit: string;
  zoneId?: string;
  systemId?: string;
  locationNote: string;
  inspectorName: string;
  responsibleContact: string;
  createdAt: string;
  generateNotice: boolean;
  noticeGeneratedAt?: string;
  routingTarget: string; // Enterprise internal safety office OR explicit regulatory demo target
  evidencePool: EvidenceRef[];
  items: InspectionItem[];
}

export interface OfflineQueuedDraft {
  clientDraftId: string;
  queuedAt: string;
  syncedCaseId?: string;
  draft: IntakeDraft;
}

export interface EnterpriseMonthlyRecord {
  month: string; // e.g. '2026-08'
  outputWanTon: number | null;
  purchasedCoalWanTon: number;
  caliberVerified: boolean;
  sourceDoc: string;
  cellCoord: string;
  note: string;
}

export interface EnterpriseArchive {
  id: string;
  name: string;
  isFictionalDemo: true;
  industry: IndustryKey;
  industryLabel: string;
  mineType?: 'underground' | 'opencast';
  address: string;
  contact: string;
  internalUnit: string;
  regulatoryDeptDemo: string;
  archiveCode: string;
  /** Explicit binding to EnterpriseMapProfile.id; undefined means map archive not yet built */
  enterpriseMapId?: string;
  ratedAnnualCapacity?: number; // 万吨
  capacityPeriodNote?: string;
  enterprisePolicies: string[];
  monthlyRecords2026?: EnterpriseMonthlyRecord[];
  monthlyRecords2025?: EnterpriseMonthlyRecord[];
  hasConflictDemo?: boolean;
  conflictDescription?: string;
}

export interface BusinessMetrics {
  scopeLabel: string;
  asOfDate: string;
  totalCases: number;
  closedCases: number;
  caseClosureRatePct: number | null; // closedCases / totalCases
  totalItems: number;
  pendingVerificationItems: number;
  excludedOrDuplicateItems: number;
  confirmedHazardItems: number; // Governance ledger ONLY counts these!
  confirmedMajorItems: number;
  confirmedGeneralItems: number;
  rectifyingOrReturnedItems: number;
  closedConfirmedItems: number;
  hazardClosureRatePct: number | null; // closedConfirmedItems / confirmedHazardItems
  overdueConfirmedItems: number; // Computed dynamically from dueDate < asOfDate
}

export type MobileRoute =
  | 'query'
  | 'intake'
  | 'ledger'
  | 'case_detail'
  | 'knowledge'
  | 'profile';

export type PcRoute =
  | 'query'
  | 'intake'
  | 'workbench'
  | 'ledger'
  | 'enterprise'
  | 'knowledge';
