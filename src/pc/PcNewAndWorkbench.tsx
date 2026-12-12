import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Database,
  Download,
  FileCheck2,
  Send,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { KNOWLEDGE_ARTICLES } from '../data/mockData';

export const PcNewCheckScreen: React.FC = () => {
  const { setPcRoute, setWorkbenchMessages, showToast } = useApp();
  const [prompt, setPrompt] = useState('');
  const [mcpEnabled, setMcpEnabled] = useState(true);

  const starters = [
    {
      title: '超能力产量核查（煤矿）',
      desc: '东矿去年原煤产量超了 30 万吨，联查 CAP-AE-24 核定产能并剔除外购煤口径核对。',
    },
    {
      title: '涉爆粉尘重大隐患判定（工贸）',
      desc: '抛光车间铝镁粉尘积尘未清且使用气枪吹扫，对照应急管理部令第10号给出核查清单。',
    },
    {
      title: '安全出口堵塞复核（多行业）',
      desc: '交叉核验移动端随手拍上报的2号车间疏散通道封堵案与近90天历史记录。',
    },
    {
      title: '瓦斯监测监控异常排查（煤矿）',
      desc: '核查采煤工作面甲烷传感器调校周期与断电闭锁联动测试台账。',
    },
  ];

  const launchInvestigation = (text: string) => {
    const q = text.trim() || starters[0].desc;
    setWorkbenchMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        time: '刚刚',
        content: q,
      },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        time: '刚刚',
        content: `已${mcpEnabled ? '通过 MCP 实时联查企业台账档案，' : ''}完成初步法规与口径交叉核验。请在右侧查看关联的法规依据、典型案例与避坑要点，并可勾选下方核查清单导出正式核查单。`,
        checklist: [
          { id: `c1-${Date.now()}`, text: '核验企业最新核定基数与现场原始计量/照片证据', checked: true },
          { id: `c2-${Date.now()}`, text: '对照重大事故隐患判定红线完成专家人工复核', checked: false },
          { id: `c3-${Date.now()}`, text: '归档核查单或一键下发复查任务至移动端网格员', checked: false },
        ],
      },
    ]);
    setPcRoute('workbench');
    showToast('已发起智能核查并进入三栏主工作台');
  };

  return (
    <div className="h-full overflow-y-auto bg-white flex flex-col items-center justify-center px-8 py-12">
      <div className="w-full max-w-[740px] space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7F7F5] border border-[#E5E5E3] text-[12px] text-[#71717A]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
            矿安智查 · 多行业深度合规核查工作台
          </div>
          <h1 className="text-[28px] font-semibold text-[#18181B] tracking-tight">
            输入隐患线索或矿井口径，发起深度核查
          </h1>
          <p className="text-[14px] text-[#71717A]">
            自动联查企业档案与四维法规知识库，输出带单元格坐标溯源的结构化核查单
          </p>
        </div>

        {/* Floating Composer */}
        <div className="rounded-[16px] border border-[#E5E5E3] bg-white p-4 shadow-[0_4px_20px_rgba(24,24,27,0.05)] space-y-3">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="例如：东矿3月实际自产原煤 31.20 万吨，是否触及超能力生产重大隐患？请联查企业台账..."
            className="w-full resize-none text-[14px] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none"
          />
          <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E3]">
            <button
              type="button"
              onClick={() => setMcpEnabled(!mcpEnabled)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[12px] font-medium transition-colors cursor-pointer ${
                mcpEnabled
                  ? 'border-[#DF5A2B] bg-[#FFF4F0] text-[#DF5A2B]'
                  : 'border-[#E5E5E3] bg-[#F7F7F5] text-[#71717A]'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              MCP 实时联查企业档案：{mcpEnabled ? '已开启' : '已关闭'}
            </button>

            <button
              type="button"
              onClick={() => launchInvestigation(prompt)}
              className="h-9 px-4 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>发起深度核查</span>
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Starter Cards */}
        <div className="grid grid-cols-2 gap-3">
          {starters.map((s) => (
            <button
              key={s.title}
              type="button"
              onClick={() => launchInvestigation(s.desc)}
              className="text-left p-4 rounded-xl border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] transition-colors space-y-1 cursor-pointer"
            >
              <div className="text-[13.5px] font-semibold text-[#18181B]">{s.title}</div>
              <div className="text-[12.5px] text-[#71717A] leading-relaxed">{s.desc}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const PcWorkbenchScreen: React.FC = () => {
  const {
    workbenchMessages,
    setWorkbenchMessages,
    workbenchLinkedReportId,
    reports,
    setPcRoute,
    setSelectedKnowledgeId,
    setSelectedEnterpriseId,
    dispatchRecheckToMobile,
    showToast,
  } = useApp();

  const [followUp, setFollowUp] = useState('');

  const linkedReport = reports.find((r) => r.id === workbenchLinkedReportId);

  const toggleChecklist = (msgId: string, itemId: string) => {
    setWorkbenchMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.checklist
          ? {
              ...m,
              checklist: m.checklist.map((c) => (c.id === itemId ? { ...c, checked: !c.checked } : c)),
            }
          : m,
      ),
    );
  };

  const handleSendFollowUp = () => {
    if (!followUp.trim()) return;
    const text = followUp.trim();
    setFollowUp('');
    setWorkbenchMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', time: '刚刚', content: text },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        time: '刚刚',
        content: `已针对「${text}」完成二次口径核对：关联企业数据工作台原始记录与法规条文一致，建议将本核查结论归档并同步下发至移动端网格员开展现场复查闭环。`,
      },
    ]);
  };

  return (
    <div className="flex h-full overflow-hidden bg-white">
      {/* Center Conversational + Evidence Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="px-6 h-14 border-b border-[#E5E5E3] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[15px] font-semibold text-[#18181B] truncate">
              智能排查三栏主工作台
            </h1>
            {linkedReport && (
              <span className="px-2 py-0.5 rounded bg-[#FFF4F0] text-[#DF5A2B] font-mono text-[11.5px] shrink-0">
                关联单号 {linkedReport.id}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedEnterpriseId(linkedReport?.enterpriseId || 'ent-dongkuang');
                setPcRoute('enterprise');
              }}
              className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] font-medium text-[#18181B] cursor-pointer"
            >
              查看源数据坐标
            </button>
            <button
              type="button"
              onClick={() => showToast('已导出《隐患深度核查单》归档文件')}
              className="h-8 px-3 rounded-lg border border-[#E5E5E3] bg-white hover:bg-[#EFEFED] text-[12.5px] font-medium text-[#18181B] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#71717A]" />
              导出核查单
            </button>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {workbenchMessages.map((msg) => (
            <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : 'space-y-3'}>
              {msg.role === 'user' ? (
                <div className="max-w-[78%] rounded-xl bg-[#F3F3F1] border border-[#E5E5E3] px-4 py-3 text-[13.5px] text-[#18181B] leading-relaxed">
                  {msg.content}
                </div>
              ) : (
                <div className="space-y-3 max-w-[92%]">
                  <div className="flex items-center gap-2 text-[12px] text-[#71717A]">
                    <Sparkles className="w-3.5 h-3.5 text-[#DF5A2B]" />
                    <span className="font-medium text-[#18181B]">矿安智查核验结论</span>
                    <span className="tabular-nums">{msg.time}</span>
                  </div>
                  <p className="text-[13.5px] text-[#18181B] leading-relaxed">
                    {msg.content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, idx) => {
                      if (part.startsWith('**') && part.endsWith('**')) {
                        return (
                          <strong key={idx} className="font-semibold text-[#18181B]">
                            {part.slice(2, -2)}
                          </strong>
                        );
                      }
                      if (part.startsWith('`') && part.endsWith('`')) {
                        return (
                          <code
                            key={idx}
                            className="px-1.5 py-0.5 mx-0.5 rounded bg-[#F3F3F1] font-mono text-[12px] text-[#DF5A2B]"
                          >
                            {part.slice(1, -1)}
                          </code>
                        );
                      }
                      return <React.Fragment key={idx}>{part}</React.Fragment>;
                    })}
                  </p>

                  {msg.tableData && (
                    <div className="rounded-xl border border-[#E5E5E3] overflow-hidden bg-white">
                      <div className="px-4 py-3 border-b border-[#E5E5E3] bg-[#FAFAFA]">
                        <div className="text-[13.5px] font-semibold text-[#18181B]">
                          {msg.tableData.title}
                        </div>
                        <div className="text-[12px] text-[#71717A] mt-0.5 tabular-nums">
                          {msg.tableData.subtitle}
                        </div>
                      </div>
                      <table className="w-full text-left border-collapse text-[12.5px]">
                        <thead>
                          <tr className="border-b border-[#E5E5E3] bg-[#FAFAFA] text-[#71717A]">
                            {msg.tableData.columns.map((col) => (
                              <th key={col} className="py-2 px-3.5 font-medium">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E5E3]">
                          {msg.tableData.rows.map((row, idx) => (
                            <tr
                              key={idx}
                              className={row.highlight ? 'bg-[#FFF4F0] text-[#DF5A2B] font-medium' : ''}
                            >
                              {row.cells.map((c, ci) => (
                                <td key={ci} className="py-2.5 px-3.5 tabular-nums">
                                  {c}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {msg.checklist && (
                    <div className="rounded-xl border border-[#E5E5E3] bg-white p-4 space-y-2.5">
                      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#18181B]">
                        <FileCheck2 className="w-4 h-4 text-[#DF5A2B]" />
                        人工复核与核查清单（可勾选）
                      </div>
                      <div className="space-y-2">
                        {msg.checklist.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => toggleChecklist(msg.id, item.id)}
                            className="w-full text-left flex items-start gap-2.5 text-[13px] cursor-pointer"
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                item.checked
                                  ? 'bg-[#DF5A2B] text-white'
                                  : 'border border-[#D4D4D2] bg-white'
                              }`}
                            >
                              {item.checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                            </span>
                            <span className={item.checked ? 'line-through text-[#71717A]' : 'text-[#18181B]'}>
                              {item.text}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Bottom Composer */}
        <div className="px-6 py-3.5 border-t border-[#E5E5E3] bg-white">
          <div className="flex items-center gap-2 rounded-xl border border-[#E5E5E3] bg-[#FAFAFA] px-3 py-2 focus-within:bg-white focus-within:border-[#18181B]">
            <input
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendFollowUp()}
              placeholder="继续追问口径差异、调取企业台账或生成执法文书..."
              className="flex-1 bg-transparent text-[13.5px] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSendFollowUp}
              className="w-8 h-8 rounded-full bg-[#DF5A2B] hover:bg-[#C94B20] text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Right Inspector Rail (340px, #FAFAFA) */}
      <aside className="w-[340px] shrink-0 border-l border-[#E5E5E3] bg-[#FAFAFA] p-4 overflow-y-auto space-y-5">
        {/* Progress Stepper */}
        <div>
          <h3 className="text-[13px] font-semibold text-[#18181B] mb-3">核查进度与联查状态</h3>
          <ol className="relative border-l border-[#E5E5E3] ml-2 space-y-4 pl-5">
            <li className="relative">
              <span className="absolute -left-[27px] top-0.5 w-3.5 h-3.5 rounded-full bg-[#16A34A] text-white flex items-center justify-center text-[9px]">
                ✓
              </span>
              <div className="text-[12.5px] font-medium text-[#18181B]">联查企业档案与 MCP</div>
              <div className="text-[11.5px] text-[#71717A] mt-0.5">已提取 CAP-AE-24 与移动端现场照片</div>
            </li>
            <li className="relative">
              <span className="absolute -left-[27px] top-0.5 w-3.5 h-3.5 rounded-full bg-[#DF5A2B] ring-4 ring-[#FFF4F0]" />
              <div className="text-[12.5px] font-medium text-[#DF5A2B]">确认比较口径与交叉核对</div>
              <div className="text-[11.5px] text-[#71717A] mt-0.5">待专家人工复核关键红线项</div>
            </li>
            <li className="relative">
              <span className="absolute -left-[27px] top-0.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#A1A1AA]" />
              <div className="text-[12.5px] font-medium text-[#71717A]">核查单归档 / 下发移动复查</div>
            </li>
          </ol>
        </div>

        {/* Linked 4D Professional References */}
        <div>
          <h3 className="text-[13px] font-semibold text-[#18181B] mb-2.5">关联专业参考（四维知识库）</h3>
          <div className="border border-[#E5E5E3] rounded-xl bg-white divide-y divide-[#E5E5E3]">
            {[
              { label: '法规依据 · 2026年第21号令第四条', tag: '3条关联 →', kb: 'kb-coal-004' },
              { label: '法规依据 · 安全生产法第四十二条', tag: '重大红线 →', kb: 'kb-exit-block' },
              { label: '典型案例 · 山西介休某煤矿超能力案', tag: '高度相似 →', kb: 'kb-coal-004' },
              { label: '注意事项 · 销量含外购、缺月严禁按零', tag: '4项避坑 →', kb: 'kb-coal-004' },
              { label: '排查方法 · 粉尘涉爆现场清扫核查步骤', tag: '查看步骤 →', kb: 'kb-dust-011' },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  const found = KNOWLEDGE_ARTICLES.find((k) => k.id === item.kb) || KNOWLEDGE_ARTICLES[0];
                  setSelectedKnowledgeId(found.id);
                  setPcRoute('knowledge_detail');
                }}
                className="w-full text-left flex items-center justify-between gap-2 p-3 hover:bg-[#EFEFED] transition-colors cursor-pointer"
              >
                <span className="text-[12.5px] text-[#18181B] leading-snug">{item.label}</span>
                <span className="text-[11.5px] font-medium text-[#DF5A2B] shrink-0">{item.tag}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Dispatch to Mobile Bridge */}
        {linkedReport && (
          <div className="rounded-xl border border-[#E5E5E3] bg-white p-3.5 space-y-2.5">
            <div className="text-[12.5px] font-semibold text-[#18181B]">双端协同流转</div>
            <p className="text-[12px] text-[#71717A] leading-relaxed">
              完成专家复核后，可直接将复查指令回推至网格员移动端「安巡智查」进行现场拍照核销。
            </p>
            <button
              type="button"
              onClick={() => dispatchRecheckToMobile(linkedReport.id)}
              className="w-full h-9 rounded-lg bg-[#DF5A2B] hover:bg-[#C94B20] text-white text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              下发复查任务至移动端 <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
