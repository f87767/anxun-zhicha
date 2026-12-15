import type {
  BowtieControlNode,
  FmeaRow,
  GeneratedArtifactRecord,
  HazopRow,
  JsaStepRow,
  LotoPointRow,
} from '../types/proDomain';

/** Triggers a real browser file download for any verified GeneratedArtifactRecord */
export function downloadArtifactFile(artifact: GeneratedArtifactRecord): { ok: boolean; error?: string } {
  if (artifact.availabilityStatus === 'failed') {
    return { ok: false, error: artifact.errorNote || '该产物生成失败，暂不可下载。' };
  }

  if (artifact.downloadUrl) {
    const a = document.createElement('a');
    a.href = artifact.downloadUrl;
    a.download = artifact.fileName;
    a.target = '_blank';
    a.rel = 'noreferrer';
    a.click();
    return { ok: true };
  }

  if (!artifact.content) {
    return { ok: false, error: '产物内容为空，未发现可下载数据。' };
  }

  const blobPayload =
    artifact.format === 'csv' ? `\uFEFF${artifact.content}` : artifact.content;
  const blob = new Blob([blobPayload], { type: `${artifact.mimeType};charset=utf-8;` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = artifact.fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { ok: true };
}

function csvEscape(v: string | number | boolean | undefined): string {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

export function buildJsaChecklistArtifact(params: {
  sceneId: string;
  enterpriseId: string;
  enterpriseName: string;
  objectPath: string;
  conditionVersion: string;
  steps: JsaStepRow[];
  createdBy: string;
  version: number;
  caseId?: string;
}): GeneratedArtifactRecord {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const headers = ['步骤序号', '作业步骤', '人员与工具', '潜在危险源', '已有控制措施', '核实状态', '缺口说明', '纳入本次作业检查'];
  const rows = params.steps.map((s) => [
    s.stepNo,
    s.stepName,
    s.personnelAndTools,
    s.hazard,
    s.existingControls,
    s.gapStatus === 'verified' ? '已核实' : s.gapStatus === 'gap' ? '存在缺口' : '待核实',
    s.gapNote,
    s.checkedForTask ? '是' : '否',
  ]);
  const content = [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  const safeName = params.enterpriseName.replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g, '');

  return {
    id: `ART-JSA-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    fileName: `${safeName}_JSA作业检查表_${params.conditionVersion}_v${params.version}.csv`,
    format: 'csv',
    mimeType: 'text/csv',
    content,
    sceneId: params.sceneId,
    enterpriseId: params.enterpriseId,
    caseId: params.caseId,
    createdAt: now,
    createdBy: params.createdBy,
    version: params.version,
    availabilityStatus: 'ready_local',
    verificationState: {
      systemReadable: true,
      modelChecked: false,
      humanConfirmed: false,
    },
    sourceSummary: `${params.objectPath}（工况 ${params.conditionVersion}，共 ${params.steps.length} 个步骤；行前检查项不等同已成立隐患）`,
  };
}

export function buildHazopTableArtifact(params: {
  sceneId: string;
  enterpriseId: string;
  enterpriseName: string;
  objectPath: string;
  conditionVersion: string;
  rows: HazopRow[];
  createdBy: string;
  version: number;
}): GeneratedArtifactRecord {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const headers = ['分析节点', '设计意图', '参数/引导词', '工艺偏差', '可能原因假设', '潜在后果', '现有保护措施', '资料缺口与建议行动', '需专业工程复核'];
  const csvRows = params.rows.map((r) => [
    r.nodeName,
    r.designIntent,
    r.parameterGuideword,
    r.deviation,
    r.possibleCauses,
    r.consequences,
    r.existingSafeguards,
    r.materialGapOrAction,
    r.needsEngineeringReview ? '是' : '否',
  ]);
  const content = [headers, ...csvRows].map((r) => r.map(csvEscape).join(',')).join('\n');
  const safeName = params.enterpriseName.replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g, '');

  return {
    id: `ART-HAZOP-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    fileName: `${safeName}_HAZOP工艺偏差分析_${params.conditionVersion}_v${params.version}.csv`,
    format: 'csv',
    mimeType: 'text/csv',
    content,
    sceneId: params.sceneId,
    enterpriseId: params.enterpriseId,
    createdAt: now,
    createdBy: params.createdBy,
    version: params.version,
    availabilityStatus: 'ready_local',
    verificationState: {
      systemReadable: true,
      modelChecked: false,
      humanConfirmed: false,
    },
    sourceSummary: `${params.objectPath}（工况 ${params.conditionVersion}，共 ${params.rows.length} 行偏差分析；材料不足处保留条件性提示）`,
  };
}

export function buildFmeaTableArtifact(params: {
  sceneId: string;
  enterpriseId: string;
  enterpriseName: string;
  objectPath: string;
  conditionVersion: string;
  rows: FmeaRow[];
  createdBy: string;
  version: number;
}): GeneratedArtifactRecord {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const headers = ['功能', '组件/部件', '失效模式', '局部与系统影响', '检测/发现手段', '当前状态', '建议措施', '数据状态（不编造RPN）'];
  const csvRows = params.rows.map((r) => [
    r.functionName,
    r.component,
    r.failureMode,
    r.localAndSystemEffect,
    r.detectionMethod,
    r.currentCondition,
    r.recommendedAction,
    r.dataStatus === 'verified' ? '已有实测/运维依据' : '缺运行/检测数据待补',
  ]);
  const content = [headers, ...csvRows].map((r) => r.map(csvEscape).join(',')).join('\n');
  const safeName = params.enterpriseName.replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g, '');

  return {
    id: `ART-FMEA-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    fileName: `${safeName}_FMEA设备失效分析_${params.conditionVersion}_v${params.version}.csv`,
    format: 'csv',
    mimeType: 'text/csv',
    content,
    sceneId: params.sceneId,
    enterpriseId: params.enterpriseId,
    createdAt: now,
    createdBy: params.createdBy,
    version: params.version,
    availabilityStatus: 'ready_local',
    verificationState: {
      systemReadable: true,
      modelChecked: false,
      humanConfirmed: false,
    },
    sourceSummary: `${params.objectPath}（工况 ${params.conditionVersion}，共 ${params.rows.length} 项失效模式；未编造故障率与 RPN 分值）`,
  };
}

export function buildLotoSheetArtifact(params: {
  sceneId: string;
  enterpriseId: string;
  enterpriseName: string;
  objectPath: string;
  conditionVersion: string;
  points: (LotoPointRow & { verifiedBy?: string; verifiedAt?: string })[];
  createdBy: string;
  version: number;
}): GeneratedArtifactRecord {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const headers = ['能量类型', '隔离边界设备', '隔离点与上锁方式', '验电/能量释放核验方法', '对应步骤', '记录状态', '核验人与备注'];
  const csvRows = params.points.map((p) => [
    p.energyType,
    p.boundaryEquipment,
    p.isolationPoint,
    p.lockTagVerifyMethod,
    p.correspondingStep,
    p.status === 'confirmed' ? '已记录核验' : p.status === 'gap' ? '存在隔离缺口' : '待现场确认',
    `${p.verifiedBy ? `${p.verifiedBy}(${p.verifiedAt || ''}) · ` : ''}${p.note}`,
  ]);
  const content = [
    ['说明：本表用于作业前隔离核对与台账留痕，页面勾选不替代现场挂锁、验电、接地与正式作业许可签发。'],
    headers,
    ...csvRows,
  ]
    .map((r) => r.map(csvEscape).join(','))
    .join('\n');
  const safeName = params.enterpriseName.replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g, '');

  return {
    id: `ART-LOTO-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    fileName: `${safeName}_LOTO能量隔离核对表_${params.conditionVersion}_v${params.version}.csv`,
    format: 'csv',
    mimeType: 'text/csv',
    content,
    sceneId: params.sceneId,
    enterpriseId: params.enterpriseId,
    createdAt: now,
    createdBy: params.createdBy,
    version: params.version,
    availabilityStatus: 'ready_local',
    verificationState: {
      systemReadable: true,
      modelChecked: false,
      humanConfirmed: false,
    },
    sourceSummary: `${params.objectPath}（共 ${params.points.length} 处隔离点；导出留痕不替代现场上锁验电）`,
  };
}

export function buildBowtieReportArtifact(params: {
  sceneId: string;
  enterpriseId: string;
  enterpriseName: string;
  objectPath: string;
  conditionVersion: string;
  hazardSource: string;
  topEvent: string;
  controls: BowtieControlNode[];
  createdBy: string;
  version: number;
}): GeneratedArtifactRecord {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const statusMap: Record<BowtieControlNode['status'], string> = {
    effective: '有效',
    failed: '失效',
    pending_verify: '待验证',
    not_applicable: '不适用',
  };
  const lines = [
    `# Bowtie 风险路径与关键控制核验报告`,
    ``,
    `- **企业与对象**：${params.enterpriseName} · ${params.objectPath}`,
    `- **工况版本**：${params.conditionVersion}`,
    `- **危险源**：${params.hazardSource}`,
    `- **顶事件**：${params.topEvent}`,
    `- **生成时间**：${now}（操作人：${params.createdBy}）`,
    ``,
    `## 关键控制屏障核验明细`,
    ``,
    `| 侧别 | 路径 | 控制措施 | 关键控制 | 状态 | 责任角色 | 证据与核验摘要 |`,
    `|---|---|---|---|---|---|---|`,
    ...params.controls.map(
      (c) =>
        `| ${c.side === 'prevention' ? '预防屏障' : '减缓屏障'} | ${c.branchTitle} | ${c.controlName} | ${c.isKeyControl ? '是' : '否'} | ${statusMap[c.status]} | ${c.ownerRole} | ${c.evidenceSummary} |`,
    ),
    ``,
    `> 说明：本报告区分“有效 / 失效 / 待验证 / 不适用”，未取得现场验证材料前不得标示有效；是否构成重大事故隐患仍须按适用标准单独核对。`,
  ];
  const safeName = params.enterpriseName.replace(/[^\u4e00-\u9fa5A-Za-z0-9_-]/g, '');

  return {
    id: `ART-BOWTIE-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    fileName: `${safeName}_Bowtie关键控制核验报告_${params.conditionVersion}_v${params.version}.md`,
    format: 'md',
    mimeType: 'text/markdown',
    content: lines.join('\n'),
    sceneId: params.sceneId,
    enterpriseId: params.enterpriseId,
    createdAt: now,
    createdBy: params.createdBy,
    version: params.version,
    availabilityStatus: 'ready_local',
    verificationState: {
      systemReadable: true,
      modelChecked: false,
      humanConfirmed: false,
    },
    sourceSummary: `${params.objectPath}（共 ${params.controls.length} 项屏障，工况 ${params.conditionVersion}）`,
  };
}
