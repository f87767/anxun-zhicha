import { getS01FixturePreset } from '../s01EntitlementPresets'
import { buildEntitlementScopeSignature } from '../../utils/productRouting'
import { company, type Doc } from './model'

export const suiteKey = typeof __WORKBENCH__ !== 'undefined' && __WORKBENCH__ ? 'anxun-workbench-suite-v1' : 'anxun-demo-suite-20261218-v1'
export const enterpriseQuery = {
  ...getS01FixturePreset('C03'),
  enterpriseId: 'enterprise-demo-jinan',
  enterpriseName: company,
  userId: 'demo-zhou',
}
export const queryScope = buildEntitlementScopeSignature(enterpriseQuery)

export function canOpenQuery() {
  try {
    const state = JSON.parse(localStorage.getItem(suiteKey) || 'null')
    return !state || (Array.isArray(state.mods) && state.mods.includes('Q'))
  } catch {
    return false
  }
}

export const notFinal = (v: string) =>
  /草案|草稿|征求意见|送审稿|待审|待核|废止|失效|已替代|未生效|draft/i.test(v)

export function canQuote(d?: Doc) {
  return !!(d && d.kind === 'law' && d.status === '现行' && d.body.trim() &&
    d.code.trim() && d.version.trim() && ['工贸', '通用'].includes(d.industry) &&
    !notFinal([d.name, d.version, d.filename].join(' ')))
}
