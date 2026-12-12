import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AppPlatform,
  ChatMessage,
  HazardItem,
  HazardLevel,
  HazardReport,
  IndustryKey,
  MobileRoute,
  OfflineDraft,
  PcRoute,
} from '../types';
import {
  ENTERPRISE_ARCHIVES,
  INDUSTRIES,
  INITIAL_ANALYSIS_HAZARDS,
  INITIAL_OFFLINE_DRAFTS,
  INITIAL_REPORTS,
  INITIAL_WORKBENCH_MESSAGES,
} from '../data/mockData';

interface AppContextValue {
  platform: AppPlatform;
  setPlatform: (p: AppPlatform) => void;
  mobileRoute: MobileRoute;
  setMobileRoute: (r: MobileRoute) => void;
  pcRoute: PcRoute;
  setPcRoute: (r: PcRoute) => void;

  industry: IndustryKey;
  setIndustry: (k: IndustryKey) => void;
  offlineMode: boolean;
  setOfflineMode: (v: boolean) => void;
  watermarkEnabled: boolean;
  setWatermarkEnabled: (v: boolean) => void;

  // Draft inspection session (Mobile Screen 1 -> 2 -> 3 -> 4)
  draftPhoto: string;
  setDraftPhoto: (url: string) => void;
  draftDetailPhoto: string;
  setDraftDetailPhoto: (url: string) => void;
  draftHazards: HazardItem[];
  setDraftHazards: React.Dispatch<React.SetStateAction<HazardItem[]>>;
  draftEnterpriseId: string;
  setDraftEnterpriseId: (id: string) => void;
  draftWorkshop: string;
  setDraftWorkshop: (w: string) => void;
  draftContact: string;
  setDraftContact: (c: string) => void;
  draftGeneratePdf: boolean;
  setDraftGeneratePdf: (v: boolean) => void;
  draftPromptText: string;
  setDraftPromptText: (t: string) => void;

  // Live synchronized data across Mobile & PC
  reports: HazardReport[];
  offlineDrafts: OfflineDraft[];
  selectedReportId: string;
  setSelectedReportId: (id: string) => void;
  lastSubmittedReportId: string;

  // PC Workbench state
  workbenchMessages: ChatMessage[];
  setWorkbenchMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  workbenchLinkedReportId: string | null;
  selectedKnowledgeId: string;
  setSelectedKnowledgeId: (id: string) => void;
  selectedEnterpriseId: string;
  setSelectedEnterpriseId: (id: string) => void;

  // Modal & Toast
  previewNoticeReportId: string | null;
  setPreviewNoticeReportId: (id: string | null) => void;
  toast: string | null;
  showToast: (msg: string) => void;

  // Business actions
  startNewMobileAnalysis: (promptText?: string, customPhotoUrl?: string) => void;
  toggleHazardSelect: (id: string) => void;
  changeHazardLevel: (id: string, level: HazardLevel) => void;
  updateHazardDeadline: (id: string, deadline: string) => void;
  updateHazardItem: (item: HazardItem) => void;
  addCustomHazard: (item: Omit<HazardItem, 'id' | 'index'>) => void;
  submitMobileReport: () => void;
  syncOfflineDraft: (draftId: string) => void;
  pushReportToPcWorkbench: (reportId: string) => void;
  dispatchRecheckToMobile: (reportId: string, expertNote?: string) => void;
  completeMobileRecheck: (reportId: string, approved: boolean) => void;
  resetDemoData: () => void;
}

const STORAGE_KEY = 'anxun_zhicha_state_v1';

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [platform, setPlatform] = useState<AppPlatform>('mobile');
  const [mobileRoute, setMobileRoute] = useState<MobileRoute>('home');
  const [pcRoute, setPcRoute] = useState<PcRoute>('ledger');

  const [industry, setIndustry] = useState<IndustryKey>('industrial');
  const [offlineMode, setOfflineMode] = useState(false);
  const [watermarkEnabled, setWatermarkEnabled] = useState(true);

  const [draftPhoto, setDraftPhoto] = useState('/images/workshop-before.jpg');
  const [draftDetailPhoto, setDraftDetailPhoto] = useState('/images/extinguisher-closeup.jpg');
  const [draftHazards, setDraftHazards] = useState<HazardItem[]>(INITIAL_ANALYSIS_HAZARDS);
  const [draftEnterpriseId, setDraftEnterpriseId] = useState('ent-huasheng');
  const [draftWorkshop, setDraftWorkshop] = useState('2号车间');
  const [draftContact, setDraftContact] = useState('王建国 · 138****4521');
  const [draftGeneratePdf, setDraftGeneratePdf] = useState(true);
  const [draftPromptText, setDraftPromptText] = useState('');

  const [reports, setReports] = useState<HazardReport[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.reports) && parsed.reports.length > 0) return parsed.reports;
      }
    } catch {
      // ignore
    }
    return INITIAL_REPORTS;
  });

  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDraft[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.offlineDrafts)) return parsed.offlineDrafts;
      }
    } catch {
      // ignore
    }
    return INITIAL_OFFLINE_DRAFTS;
  });

  const [selectedReportId, setSelectedReportId] = useState<string>('YD-20261212-004');
  const [lastSubmittedReportId, setLastSubmittedReportId] = useState<string>('YD-20261212-004');

  const [workbenchMessages, setWorkbenchMessages] = useState<ChatMessage[]>(INITIAL_WORKBENCH_MESSAGES);
  const [workbenchLinkedReportId, setWorkbenchLinkedReportId] = useState<string | null>('MK-20261212-011');
  const [selectedKnowledgeId, setSelectedKnowledgeId] = useState<string>('kb-coal-004');
  const [selectedEnterpriseId, setSelectedEnterpriseId] = useState<string>('ent-dongkuang');

  const [previewNoticeReportId, setPreviewNoticeReportId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ reports, offlineDrafts }));
    } catch {
      // ignore
    }
  }, [reports, offlineDrafts]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const startNewMobileAnalysis = (promptText?: string, customPhotoUrl?: string) => {
    if (customPhotoUrl) {
      setDraftPhoto(customPhotoUrl);
    } else {
      setDraftPhoto('/images/workshop-before.jpg');
    }
    setDraftDetailPhoto('/images/extinguisher-closeup.jpg');
    if (promptText) {
      setDraftPromptText(promptText);
    }
    setDraftHazards(INITIAL_ANALYSIS_HAZARDS.map((h) => ({ ...h })));
    setMobileRoute('analysis');
  };

  const toggleHazardSelect = (id: string) => {
    setDraftHazards((prev) => prev.map((h) => (h.id === id ? { ...h, selected: !h.selected } : h)));
  };

  const changeHazardLevel = (id: string, level: HazardLevel) => {
    setDraftHazards((prev) =>
      prev.map((h) =>
        h.id === id
          ? {
              ...h,
              level,
              deadline: level === 'major' ? '立即整改' : '3日内',
            }
          : h,
      ),
    );
    showToast(level === 'major' ? '已人工改判为「重大隐患」' : '已人工调整为「一般隐患」');
  };

  const updateHazardDeadline = (id: string, deadline: string) => {
    setDraftHazards((prev) => prev.map((h) => (h.id === id ? { ...h, deadline } : h)));
  };

  const updateHazardItem = (item: HazardItem) => {
    setDraftHazards((prev) => prev.map((h) => (h.id === item.id ? item : h)));
    showToast('隐患明细已更新');
  };

  const addCustomHazard = (item: Omit<HazardItem, 'id' | 'index'>) => {
    setDraftHazards((prev) => [
      ...prev,
      {
        ...item,
        id: `hz-${Date.now()}`,
        index: prev.length + 1,
      },
    ]);
    showToast('已新增 1 条现场隐患');
  };

  const submitMobileReport = () => {
    const selected = draftHazards.filter((h) => h.selected);
    const enterprise = ENTERPRISE_ARCHIVES.find((e) => e.id === draftEnterpriseId) || ENTERPRISE_ARCHIVES[0];
    const indMeta = INDUSTRIES.find((i) => i.key === industry) || INDUSTRIES[0];

    if (offlineMode) {
      const newDraft: OfflineDraft = {
        id: `OFF-${String(Date.now()).slice(-4)}`,
        enterpriseName: enterprise.name,
        workshop: draftWorkshop,
        industry,
        hazardSummary: `${selected[0]?.title || '现场隐患'} · 共${selected.length}项`,
        photoCount: 2,
        savedAt: '刚刚 弱网暂存',
        gpsLocation: `${enterprise.address}（离线缓存）`,
      };
      setOfflineDrafts((prev) => [newDraft, ...prev]);
      showToast('当前为弱网模式，已安全存入「我的 → 离线待同步队列」');
      setMobileRoute('profile');
      return;
    }

    const seq = String(reports.length + 5).padStart(3, '0');
    const newId = `YD-20261212-${seq}`;
    const majorCount = selected.filter((h) => h.level === 'major').length;
    const nowStr = new Date().toTimeString().slice(0, 5);

    const newReport: HazardReport = {
      id: newId,
      source: 'mobile',
      industry,
      industryLabel: indMeta.label,
      enterpriseId: enterprise.id,
      enterpriseName: enterprise.name,
      workshop: draftWorkshop,
      gpsLocation: `${enterprise.address} · ${nowStr} 自动定位`,
      department: enterprise.department || indMeta.department,
      gridName: enterprise.gridName || indMeta.grid,
      inspectorName: '陈志明',
      enterpriseContact: draftContact,
      createdAt: `今天 ${nowStr}`,
      status: 'pending_review',
      countdownText: majorCount > 0 ? `含${majorCount}项重大 · 立即整改` : `${selected.length}项一般 · 3日内整改`,
      noticeSigned: false,
      noticePdfGenerated: draftGeneratePdf,
      pcExpertNote: '移动端刚同步入池，待 PC 端专家复核或带入三栏工作台深度联查。',
      beforePhoto: draftPhoto,
      detailPhoto: draftDetailPhoto,
      afterPhoto: '/images/workshop-after.jpg',
      afterChecked: false,
      hazards: selected.map((h, idx) => ({ ...h, index: idx + 1 })),
      timeline: [
        { time: `12-12 ${nowStr}`, text: `移动端「安巡智查」现场拍照上报（${indMeta.grid} · 陈志明）`, done: true },
        { time: `12-12 ${nowStr}`, text: '已自动同步至 PC「矿安智查」上报台账', done: true },
        { time: '进行中', text: '等待企业现场扫码签收告知书与 PC 专家复核', done: false, active: true },
      ],
    };

    setReports((prev) => [newReport, ...prev]);
    setLastSubmittedReportId(newId);
    setSelectedReportId(newId);
    setMobileRoute('success');
    showToast(`已上报 ${newId} 并实时同步至 PC 监管台账`);
  };

  const syncOfflineDraft = (draftId: string) => {
    const draft = offlineDrafts.find((d) => d.id === draftId);
    if (!draft) return;
    const seq = String(reports.length + 5).padStart(3, '0');
    const newId = `YD-20261212-${seq}`;
    const indMeta = INDUSTRIES.find((i) => i.key === draft.industry) || INDUSTRIES[0];

    const syncedReport: HazardReport = {
      id: newId,
      source: 'mobile',
      industry: draft.industry,
      industryLabel: indMeta.label,
      enterpriseId: 'ent-huasheng',
      enterpriseName: draft.enterpriseName,
      workshop: draft.workshop,
      gpsLocation: draft.gpsLocation,
      department: indMeta.department,
      gridName: indMeta.grid,
      inspectorName: '陈志明',
      enterpriseContact: '现场值班电工 · 138****9021',
      createdAt: '刚刚（离线补传）',
      status: 'pending_review',
      countdownText: '离线补传 · 待PC复核',
      noticeSigned: false,
      noticePdfGenerated: true,
      beforePhoto: '/images/workshop-before.jpg',
      afterPhoto: '/images/workshop-after.jpg',
      hazards: [
        {
          id: `hz-off-${Date.now()}`,
          index: 1,
          title: '地下配电室电缆沟盖板缺失、防鼠挡板未安装',
          level: 'general',
          selected: true,
          description: draft.hazardSummary,
          lawCitation: '《工贸企业有限空间及电气安全规范》相关条款',
          lawCode: 'LAW-ELEC-008',
          lawFullText: '配电室电缆沟应盖板齐全平整，出入口应装设防小动物挡板并保持绝缘垫完好。',
          rectificationAdvice: '立即补齐绝缘盖板与防鼠挡板，3日内复查',
          deadline: '3日内',
          knowledgeId: 'kb-fire-ext',
          pitfalls: ['同步核查配电室应急照明与二氧化碳灭火器配置'],
          similarCases: [],
        },
      ],
      timeline: [
        { time: '12-12 14:20', text: '弱网环境本地安全暂存（含 2 张水印实拍图）', done: true },
        { time: '刚刚', text: '恢复网络并一键补传至 PC「矿安智查」台账', done: true },
        { time: '进行中', text: '等待 PC 端专家复核并下发复查', done: false, active: true },
      ],
    };

    setOfflineDrafts((prev) => prev.filter((d) => d.id !== draftId));
    setReports((prev) => [syncedReport, ...prev]);
    setSelectedReportId(newId);
    showToast(`离线记录已补传为 ${newId}，PC 台账已同步`);
  };

  const pushReportToPcWorkbench = (reportId: string) => {
    const rep = reports.find((r) => r.id === reportId);
    if (!rep) return;

    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId && r.status === 'pending_review'
          ? {
              ...r,
              status: 'investigating',
              countdownText: 'PC 三栏核查中',
              timeline: [
                ...r.timeline.map((t) => ({ ...t, active: false })),
                { time: '刚刚', text: 'PC 端专家已带入「智能排查三栏主工作台」开展深度核验', done: true, active: true },
              ],
            }
          : r,
      ),
    );

    const majorCount = rep.hazards.filter((h) => h.level === 'major').length;
    setWorkbenchLinkedReportId(reportId);
    setWorkbenchMessages([
      {
        id: `msg-sync-u-${Date.now()}`,
        role: 'user',
        time: '刚刚',
        content: `已从移动端「安巡智查」上报台账带入单号 ${rep.id}（${rep.enterpriseName} · ${rep.workshop}），请联查企业历史档案并复核其 ${rep.hazards.length} 项隐患的法规判定口径。`,
      },
      {
        id: `msg-sync-a-${Date.now() + 1}`,
        role: 'assistant',
        time: '刚刚',
        content: `已自动接入移动端现场照片（2 张带水印原图）、GPS 定位（${rep.gpsLocation}）及企业档案（**${rep.enterpriseName}**）。经与四维专业知识库交叉核验，确认包含 **${majorCount} 项重大隐患**，建议立即下发复查任务至网格员移动端进行闭环核销。`,
        tableData: {
          title: `移动端上报单 ${rep.id} 法规交叉复核表`,
          subtitle: `检查对象：${rep.enterpriseName} · ${rep.workshop} · 上报人：${rep.inspectorName}`,
          columns: ['序号', '隐患名称', '判定等级', '匹配法规依据', '建议时限'],
          rows: rep.hazards.map((h) => ({
            cells: [
              `#${h.index}`,
              h.title,
              h.level === 'major' ? '重大隐患' : '一般隐患',
              h.lawCitation,
              h.deadline,
            ],
            highlight: h.level === 'major',
          })),
        },
        checklist: [
          { id: 'c-m1', text: '复核现场全景与近景压力表照片证据链完整性', checked: true },
          { id: 'c-m2', text: '确认企业负责人已完成《现场隐患整改告知书》电子签收', checked: rep.noticeSigned },
          { id: 'c-m3', text: '下发复查任务至移动端，要求整改后同角度拍照比对核销', checked: false },
        ],
      },
    ]);
    setPlatform('pc');
    setPcRoute('workbench');
    showToast(`已将 ${reportId} 带入 PC「智能排查三栏主工作台」`);
  };

  const dispatchRecheckToMobile = (reportId: string, expertNote?: string) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: 'pending_recheck',
              countdownText: '待现场复查 · PC已派单',
              pcExpertNote:
                expertNote ||
                r.pcExpertNote ||
                'PC 端专家已完成深度复核，请网格员前往现场同角度拍照比对并确认核销。',
              timeline: [
                ...r.timeline.map((t) => ({ ...t, active: false, done: true })),
                { time: '刚刚', text: 'PC 端已下发复查核销任务至移动端「安巡智查」', done: false, active: true },
              ],
            }
          : r,
      ),
    );
    showToast(`已向移动端网格员下发 ${reportId} 复查任务`);
  };

  const completeMobileRecheck = (reportId: string, approved: boolean) => {
    setReports((prev) =>
      prev.map((r) =>
        r.id === reportId
          ? {
              ...r,
              status: approved ? 'closed' : 'rectifying',
              countdownText: approved ? '已复查闭环' : '已退回重改',
              afterChecked: approved,
              timeline: [
                ...r.timeline.map((t) => ({ ...t, active: false, done: true })),
                {
                  time: '刚刚',
                  text: approved
                    ? '现场拍照比对通过，已确认复查核销并同步 PC 监管台账归档'
                    : '现场复查未达标，已退回企业限期重新整改并同步 PC 台账',
                  done: approved,
                  active: !approved,
                },
              ],
            }
          : r,
      ),
    );
    showToast(approved ? `${reportId} 已复查核销闭环，PC 台账同步更新` : `${reportId} 已退回企业重新整改`);
    setMobileRoute('ledger');
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setReports(INITIAL_REPORTS);
    setOfflineDrafts(INITIAL_OFFLINE_DRAFTS);
    setDraftHazards(INITIAL_ANALYSIS_HAZARDS);
    setWorkbenchMessages(INITIAL_WORKBENCH_MESSAGES);
    setWorkbenchLinkedReportId('MK-20261212-011');
    setSelectedReportId('YD-20261212-004');
    showToast('已重置双端演示数据');
  };

  return (
    <AppContext.Provider
      value={{
        platform,
        setPlatform,
        mobileRoute,
        setMobileRoute,
        pcRoute,
        setPcRoute,
        industry,
        setIndustry,
        offlineMode,
        setOfflineMode,
        watermarkEnabled,
        setWatermarkEnabled,
        draftPhoto,
        setDraftPhoto,
        draftDetailPhoto,
        setDraftDetailPhoto,
        draftHazards,
        setDraftHazards,
        draftEnterpriseId,
        setDraftEnterpriseId,
        draftWorkshop,
        setDraftWorkshop,
        draftContact,
        setDraftContact,
        draftGeneratePdf,
        setDraftGeneratePdf,
        draftPromptText,
        setDraftPromptText,
        reports,
        offlineDrafts,
        selectedReportId,
        setSelectedReportId,
        lastSubmittedReportId,
        workbenchMessages,
        setWorkbenchMessages,
        workbenchLinkedReportId,
        selectedKnowledgeId,
        setSelectedKnowledgeId,
        selectedEnterpriseId,
        setSelectedEnterpriseId,
        previewNoticeReportId,
        setPreviewNoticeReportId,
        toast,
        showToast,
        startNewMobileAnalysis,
        toggleHazardSelect,
        changeHazardLevel,
        updateHazardDeadline,
        updateHazardItem,
        addCustomHazard,
        submitMobileReport,
        syncOfflineDraft,
        pushReportToPcWorkbench,
        dispatchRecheckToMobile,
        completeMobileRecheck,
        resetDemoData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
