/**
 * Explicit Frontend/Backend Integration Boundary & Capability Matrix.
 * - Live Read-Only Knowledge Engine Contract: POST /api/v1/search & POST /api/v1/search/detail
 * - Everything else in this frontend delivery runs on an isolated local mock service with synthetic data.
 */

export interface CapabilityBoundaryItem {
  capability: string;
  status: 'api_contract_ready_mock_fallback' | 'simulated_local' | 'disabled_pending_backend';
  endpointOrContract: string;
  note: string;
}

export const BACKEND_INTEGRATION_CHECKLIST: CapabilityBoundaryItem[] = [
  {
    capability: '知识库只读检索（法规/重大标准/方法/案例）',
    status: 'api_contract_ready_mock_fallback',
    endpointOrContract: 'POST /api/v1/search { query, limit }',
    note: '已按只读接口规范封装；未配置 VITE_KNOWLEDGE_API_BASE 时回退本地合规样例库。绝不调用知识后台上传/发布接口。',
  },
  {
    capability: '知识条文原文与版本详情拉取',
    status: 'api_contract_ready_mock_fallback',
    endpointOrContract: 'POST /api/v1/search/detail { snapshot, ref }',
    note: '支持引用快照过期后自动重新检索。',
  },
  {
    capability: '企业档案与历史产量/台账联查',
    status: 'simulated_local',
    endpointOrContract: '待后端提供企业档案与台账查询接口',
    note: '当前使用虚构演示企业（清河井工煤矿、华盛精密制造等），支持关闭联查与冲突/缺失如实提示。',
  },
  {
    capability: '检查单、分项线索、复核与整改闭环持久化',
    status: 'simulated_local',
    endpointOrContract: '待后端提供检查事项/分项/复核持久化 API',
    note: '当前使用同浏览器版本隔离缓存（anxun_zhicha_v2_state），供手机与电脑视图共用演示数据，非真实跨设备联网同步。',
  },
  {
    capability: '现场图片视觉识别 / 语音转写 / GPS 定位',
    status: 'simulated_local',
    endpointOrContract: '待后端接入视觉/语音模型及终端定位能力',
    note: '仅内置标注样例支持模拟看图分析；自定义上传图片明确进入人工补充，不套用预设答案。',
  },
  {
    capability: '电子签收二维码 / 短信推送 / 正式 PDF 文书 / 监管上报通道',
    status: 'disabled_pending_backend',
    endpointOrContract: '待后端接入签收服务、文书模板引擎与监管上报网关',
    note: '企业内部默认场景不自动上报监管部门；预览文书仅作本地模拟查看，导出提供真实 CSV/JSON 下载。',
  },
];
