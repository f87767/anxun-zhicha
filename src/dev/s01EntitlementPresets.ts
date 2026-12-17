import {
  createLegacyCompatEntitlements,
  type ProductEntitlementSnapshot,
} from '../types/productShell.ts';

/**
 * STRICTLY FIXTURE-ONLY Section 01 Product Combination (C01–C07) & Auth Anomaly (E01) Presets.
 *
 * - Imported ONLY by `src/dev/FixtureDevHost.tsx` (which is dead-code-eliminated in `npm run build:live`).
 * - ZERO simulated enterprises, preset IDs, or entitlement toggles enter the live `/work/` `dist/` bundle!
 * - All names are explicitly fictional.
 */

export type S01FixturePresetId =
  | 'legacy'
  | 'C01'
  | 'C02'
  | 'C03'
  | 'C04'
  | 'C05'
  | 'C06'
  | 'C07'
  | 'E01_unsubscribed'
  | 'E01_loading'
  | 'E01_error'
  | 'E01_no_hazard_create'
  | 'E01_revoked'
  | 'E01_enterprise_b';

export interface S01FixturePresetMeta {
  id: S01FixturePresetId;
  label: string;
  entitlements: ProductEntitlementSnapshot;
}

/** Trusted sample task kinds from fixture sample snapshots (NEVER guessed from task titles!) */
const FIXTURE_SAMPLE_TRUSTED_KINDS: Record<string, 'query' | 'inspection'> = {
  '00000000000000000000000000000001': 'query',
  '00000000000000000000000000000002': 'query',
  '00000000000000000000000000000003': 'query',
  '00000000000000000000000000000004': 'query',
  '00000000000000000000000000000005': 'query',
  '00000000000000000000000000000006': 'query',
  '00000000000000000000000000000007': 'inspection',
  '00000000000000000000000000000008': 'inspection',
  '00000000000000000000000000000009': 'query',
  '0000000000000000000000000000000a': 'query',
};

function makeEntitled(params: {
  enterpriseId?: string;
  enterpriseName?: string;
  userId?: string;
  roleLabel?: string;
  risk: boolean;
  hazard: boolean;
  legal: boolean;
  hazardCreate?: boolean;
  hazardWrite?: boolean;
}): ProductEntitlementSnapshot {
  const hazardCreate = params.hazard && (params.hazardCreate ?? true);
  const hazardWrite = params.hazard && (params.hazardWrite ?? true);
  const legalQuery = params.legal;
  return {
    source: 'entitled',
    status: 'ready',
    errorMessage: null,
    enterpriseId: params.enterpriseId ?? 'demo-org-alpha',
    enterpriseName: params.enterpriseName ?? '示范企业甲（虚构）',
    userId: params.userId ?? 'demo-user-01',
    roleLabel: params.roleLabel ?? '安全专责',
    products: {
      risk: params.risk,
      hazard: params.hazard,
      legal: params.legal,
    },
    permissions: {
      riskCreate: params.risk,
      hazardCreate,
      hazardWrite,
      legalQuery,
      crossDraftToHazard: params.legal && params.hazard && hazardCreate,
      crossDraftToRisk: false,
    },
    trustedTaskKinds: { ...FIXTURE_SAMPLE_TRUSTED_KINDS },
  };
}

export const S01_FIXTURE_PRESETS: S01FixturePresetMeta[] = [
  {
    id: 'legacy',
    label: '旧兼容模式（同 live SWA-4.1）',
    entitlements: createLegacyCompatEntitlements(),
  },
  {
    id: 'C01',
    label: 'C01 · 仅风险（R）',
    entitlements: makeEntitled({ risk: true, hazard: false, legal: false }),
  },
  {
    id: 'C02',
    label: 'C02 · 仅隐患（H）',
    entitlements: makeEntitled({ risk: false, hazard: true, legal: false }),
  },
  {
    id: 'C03',
    label: 'C03 · 仅法规（Q）',
    entitlements: makeEntitled({ risk: false, hazard: false, legal: true }),
  },
  {
    id: 'C04',
    label: 'C04 · 风险+隐患（R+H）',
    entitlements: makeEntitled({ risk: true, hazard: true, legal: false }),
  },
  {
    id: 'C05',
    label: 'C05 · 风险+法规（R+Q）',
    entitlements: makeEntitled({ risk: true, hazard: false, legal: true }),
  },
  {
    id: 'C06',
    label: 'C06 · 隐患+法规（H+Q）',
    entitlements: makeEntitled({ risk: false, hazard: true, legal: true }),
  },
  {
    id: 'C07',
    label: 'C07 · 全开（R+H+Q）',
    entitlements: makeEntitled({ risk: true, hazard: true, legal: true }),
  },
  {
    id: 'E01_unsubscribed',
    label: 'E01 · 未开通任何模块',
    entitlements: {
      source: 'entitled',
      status: 'unsubscribed',
      errorMessage: '当前企业暂未开通任何安巡智查产品模块（演示态）。',
      enterpriseId: 'demo-org-alpha',
      enterpriseName: '示范企业甲（虚构）',
      userId: 'demo-user-01',
      roleLabel: '访客',
      products: { risk: false, hazard: false, legal: false },
      permissions: {
        riskCreate: false,
        hazardCreate: false,
        hazardWrite: false,
        legalQuery: false,
        crossDraftToHazard: false,
        crossDraftToRisk: false,
      },
      trustedTaskKinds: null,
    },
  },
  {
    id: 'E01_loading',
    label: 'E01 · 权限读取中',
    entitlements: {
      source: 'entitled',
      status: 'loading',
      errorMessage: null,
      enterpriseId: null,
      enterpriseName: null,
      userId: null,
      products: { risk: false, hazard: false, legal: false },
      permissions: {
        riskCreate: false,
        hazardCreate: false,
        hazardWrite: false,
        legalQuery: false,
        crossDraftToHazard: false,
        crossDraftToRisk: false,
      },
      trustedTaskKinds: null,
    },
  },
  {
    id: 'E01_error',
    label: 'E01 · 权限读取失败（禁回退旧兼容）',
    entitlements: {
      source: 'entitled',
      status: 'error',
      errorMessage: '授权服务暂时不可达（模拟 503），未回退到旧兼容入口。',
      enterpriseId: null,
      enterpriseName: null,
      userId: null,
      products: { risk: false, hazard: false, legal: false },
      permissions: {
        riskCreate: false,
        hazardCreate: false,
        hazardWrite: false,
        legalQuery: false,
        crossDraftToHazard: false,
        crossDraftToRisk: false,
      },
      trustedTaskKinds: null,
    },
  },
  {
    id: 'E01_no_hazard_create',
    label: 'E01 · 隐患无创建权（H+Q 只读）',
    entitlements: makeEntitled({
      risk: false,
      hazard: true,
      legal: true,
      hazardCreate: false,
      hazardWrite: false,
      roleLabel: '查阅员（无创建权）',
    }),
  },
  {
    id: 'E01_revoked',
    label: 'E01 · 权限已收回',
    entitlements: {
      source: 'entitled',
      status: 'unsubscribed',
      errorMessage: '您的账号访问权限已被管理员收回，已立即清空旧页面与未发内容。',
      enterpriseId: 'demo-org-alpha',
      enterpriseName: '示范企业甲（虚构）',
      userId: 'demo-user-01',
      roleLabel: '已撤权',
      products: { risk: false, hazard: false, legal: false },
      permissions: {
        riskCreate: false,
        hazardCreate: false,
        hazardWrite: false,
        legalQuery: false,
        crossDraftToHazard: false,
        crossDraftToRisk: false,
      },
      trustedTaskKinds: null,
    },
  },
  {
    id: 'E01_enterprise_b',
    label: 'E01 · 切换企业（示范企业乙 R+H+Q）',
    entitlements: makeEntitled({
      enterpriseId: 'demo-org-beta',
      enterpriseName: '示范企业乙（虚构）',
      userId: 'demo-user-02',
      roleLabel: '安全总监',
      risk: true,
      hazard: true,
      legal: true,
    }),
  },
];

export function getS01FixturePreset(id: S01FixturePresetId): ProductEntitlementSnapshot {
  return (
    S01_FIXTURE_PRESETS.find((p) => p.id === id)?.entitlements || createLegacyCompatEntitlements()
  );
}
