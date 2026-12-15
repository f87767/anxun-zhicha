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
    capability: 'QwenPaw 连续任务执行与 SSE 流式事件接入',
    status: 'api_contract_ready_mock_fallback',
    endpointOrContract: 'POST /api/console/chat (Header: X-Agent-Id, stream: true)',
    note: '已封装 AgentClient 与任务区抽屉；切换为「真实服务模式」后直连配置地址，异常时不静默回落演示数据。',
  },
  {
    capability: '知识库只读检索与条文原文详情',
    status: 'api_contract_ready_mock_fallback',
    endpointOrContract: 'POST /api/v1/search & POST /api/v1/search/detail',
    note: '支持快照过期精确同 ref 校验与版本核对提醒，绝不静默替换无关条文。',
  },
  {
    capability: '企业档案、检查分项、专业分析与地图统一持久仓',
    status: 'simulated_local',
    endpointOrContract: '本地 v3 统一仓（anxun_zhicha_v3_domain_state），预留业务后端同步接口',
    note: '台账、地图三视图、专业分析保存与专项治理共用同一业务数据；同浏览器 PC/手机视图共享，非跨设备联网同步。',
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
