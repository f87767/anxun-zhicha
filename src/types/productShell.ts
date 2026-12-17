/**
 * Section 01 Product Shell & Entitlement Domain Types.
 *
 * Strictly separates product navigation (`risk`, `hazard`, `legal`, `todo`)
 * from SWA-4.1 wire `Context.kind` (`'query' | 'inspection'`).
 * NEVER sends `'risk'` to SWA-4.1 and NEVER infers authorization from URL,
 * localStorage, task names, model availability, or `capabilities.features`.
 */

export type ProductKey = 'risk' | 'hazard' | 'legal';

export type ShellViewKey = 'todo' | ProductKey;

export type EntitlementSource = 'legacy_compat' | 'entitled';

export type EntitlementStatus = 'loading' | 'ready' | 'error' | 'unsubscribed';

export interface ProductEntitlementSnapshot {
  /**
   * - `'legacy_compat'`: Default live transition mode for SWA-4.1 deployments without a
   *   3-product entitlement contract. Preserves ONLY existing `hazard` + `legal` paths,
   *   with ZERO simulated risk, personal todo, enterprise switcher, or invented auth.
   * - `'entitled'`: Active entitlement contract mode (formal entitlement service or
   *   fixture C01–C07 / E01 harness). Failure or revocation NEVER falls back to `'legacy_compat'`.
   */
  source: EntitlementSource;
  status: EntitlementStatus;
  errorMessage?: string | null;
  enterpriseId: string | null;
  enterpriseName: string | null;
  userId: string | null;
  roleLabel?: string | null;
  products: {
    risk: boolean;
    hazard: boolean;
    legal: boolean;
  };
  permissions: {
    riskCreate: boolean;
    hazardCreate: boolean;
    hazardWrite: boolean;
    legalQuery: boolean;
    /** Cross-product quick draft from valid Legal result -> Hazard inspection task */
    crossDraftToHazard: boolean;
    /** Reserved for Section 14 (always false in Section 01) */
    crossDraftToRisk: boolean;
  };
  /**
   * Trusted server/entitlement task-kind map (`taskId -> 'query' | 'inspection'`).
   * Only populated when trusted metadata exists — NEVER guessed from task titles!
   */
  trustedTaskKinds?: Record<string, 'query' | 'inspection'> | null;
}

export interface ProductMetaInfo {
  key: ProductKey;
  name: string;
  shortName: string;
  tagline: string;
}

export const PRODUCT_META: Record<ProductKey, ProductMetaInfo> = {
  risk: {
    key: 'risk',
    name: '风险分级管控',
    shortName: '风险管控',
    tagline: '情景辨识、评价审核与管控验证',
  },
  hazard: {
    key: 'hazard',
    name: '隐患排查治理',
    shortName: '隐患治理',
    tagline: '现场核查、底稿编辑与整改跟踪',
  },
  legal: {
    key: 'legal',
    name: '法规查询助手',
    shortName: '法规助手',
    tagline: '条款原文检索、版本比对与依据核验',
  },
};

export const ORDERED_PRODUCTS: ProductKey[] = ['hazard', 'risk', 'legal'];

/**
 * Live SWA-4.1 transition fallback when no 3-product entitlement contract is mounted.
 * Strictly preserves existing `legal` (query) + `hazard` (inspection) paths only.
 */
export function createLegacyCompatEntitlements(): ProductEntitlementSnapshot {
  return {
    source: 'legacy_compat',
    status: 'ready',
    errorMessage: null,
    enterpriseId: null,
    enterpriseName: null,
    userId: null,
    roleLabel: null,
    products: {
      risk: false,
      hazard: true,
      legal: true,
    },
    permissions: {
      riskCreate: false,
      hazardCreate: true,
      hazardWrite: true,
      legalQuery: true,
      crossDraftToHazard: true,
      crossDraftToRisk: false,
    },
    trustedTaskKinds: null,
  };
}
