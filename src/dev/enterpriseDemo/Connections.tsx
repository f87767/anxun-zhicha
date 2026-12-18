import { useState } from 'react'
import { ArrowRight, Cable, CirclePause, FolderSync, Play, Server, ShieldCheck, X } from 'lucide-react'
import { machines, today } from './model'
import type { Props } from './model'
import './connections.css'

// Local fixture only. No endpoint, secret, live authorization or network activity.
export type ConnectionState = { paused: boolean; runs: number; revoked?: boolean }
export const initialConnection: ConnectionState = { paused: false, runs: 0 }
export const lastSample = (link: ConnectionState) => today + ' ' + (link.runs ? '10:15' : '08:30')
type Info = { name: string; adapter: string; scope: string; note: string }
const system: Info = {
  name: '设备管理系统',
  adapter: 'API',
  scope: '一厂 · 已登记设备',
  note: '按设备编号核对名称和所属区域，保留源系统编号。',
}
export function EquipmentSource({ p, link, idx }: { p: Props; link: ConnectionState; idx: number }) {
  return (
    <div className="cn-source">
      <div>
        <h3>
          设备管理系统 <span className="tag blue">模拟来源</span>
        </h3>
        <p className="muted">
          源编号 EQ-10{idx + 1} · {link.paused ? '同步已暂停 · ' : ''}上次模拟同步 {lastSample(link)}
        </p>
      </div>
      <button className="link" onClick={() => p.go('systems', 'JG-0' + (idx + 1))}>
        查看连接 <ArrowRight size={14} />
      </button>
    </div>
  )
}
export default function Connections({
  p,
  link,
  save,
  equipment,
}: {
  p: Props
  link: ConnectionState
  save: (v: ConnectionState) => void
  equipment: boolean
}) {
  const [info, setInfo] = useState<Info | null>(null)
  const [preview, show] = useState(false)
  const rows: Info[] = [
    system,
    {
      name: '企业文档系统',
      adapter: 'MCP / API',
      scope: '授权目录 · 企业制度、规程',
      note: '计划按文件编号和版本保留来源。需要确定目录权限、原文定位与版本替代规则。',
    },
    {
      name: '组织人员系统',
      adapter: 'API',
      scope: '一厂 · 部门、岗位与人员编号',
      note: '计划通过组织编码和人员编号核对责任归属，需确认人员可见范围。',
    },
    ...(p.mods.includes('H') || p.mods.includes('R')
      ? [
          {
            name: '企业安全管理系统',
            adapter: 'API / 台账导出',
            scope: [p.mods.includes('H') ? '隐患台账' : '', p.mods.includes('R') ? '风险与措施' : '']
              .filter(Boolean)
              .join('、'),
            note: '计划核对来源系统、业务编号、状态和时间范围。待核记录不得覆盖本地业务。',
          },
        ]
      : []),
  ]
  const paused = link.paused
  const revoked = !!link.revoked
  function toggle() {
    save({ ...link, paused: !paused })
    show(false)
    p.toast(paused ? '已恢复模拟连接' : '模拟同步已暂停，原有设备档案保留')
  }
  const indexByFocus = machines.findIndex((_, i) => p.focus === 'JG-0' + (i + 1))
  return (
    <div className="page">
      <header className="pagehead">
        <div>
          <h1>系统连接</h1>
          <p>统一查看企业已有系统、数据范围和同步记录。</p>
        </div>
        <span className="tag blue">
          <ShieldCheck size={14} />
          离线样例 · 只读
        </span>
      </header>
      <section className="panel cn-list">
        <div className="cn-heading">
          <h2>数据来源</h2>
          <p className="muted">仅演示连接流程，不访问外部系统，不收集账号或密钥。</p>
          <button className="link" onClick={() => {
            save({ ...initialConnection, revoked: !revoked })
            show(false)
            setInfo(null)
            p.toast(revoked ? '已恢复样例读取权限' : '已收起来源和同步记录，本地档案保留')
          }}>{revoked ? '恢复设备读取授权' : '撤回设备读取授权'}</button>
        </div>
        {revoked && <p className="pad muted">设备管理系统 · 已撤回读取授权</p>}
        {rows.map((s, i) => revoked && i === 0 ? null : (
          <div key={s.name} className="cn-item">
            <span className={'cn-icon ' + (i ? '' : 'cn-green')}>
              {i ? <Cable size={20} /> : <Server size={20} />}
            </span>
            <div>
              <h3>{s.name}</h3>
              <p className="muted">
                {s.adapter} · {i ? '规划接入' : '只读'}
              </p>
            </div>
            <div className="cn-desc">
              {s.scope}
              <p className="muted">{i ? '尚未同步' : '上次模拟同步 ' + lastSample(link)}</p>
            </div>
            <span className={'tag ' + (i ? '' : paused ? 'orange' : 'green')}>
              {i ? '待接入' : paused ? '模拟已暂停' : '模拟连接'}
            </span>
            {i ? (
              <button className="link cn-action" onClick={() => setInfo(s)}>
                接入说明
              </button>
            ) : (
              <button className="link cn-action" onClick={toggle}>
                {paused ? <Play size={14} /> : <CirclePause size={14} />}
                {paused ? '恢复模拟' : '暂停模拟'}
              </button>
            )}
          </div>
        ))}
      </section>
      {!revoked && <section className="panel pad ax-gap">
        <div className="between">
          <div>
            <h2>设备档案对应关系</h2>
            <p className="muted">一厂 · 设备管理系统 · {machines.length} 台已对应 · 按来源编号匹配</p>
            <p className="muted">样例数据截至 {today} 08:30 · 无同步异常</p>
          </div>
          <button className="btn primary" disabled={paused} onClick={() => show(true)}>
            <FolderSync size={16} />
            模拟同步
          </button>
        </div>
        {paused && <p className="muted">模拟同步已暂停。以下为上次核对结果。</p>}
        {!!link.runs && (
          <p className="cn-result" role="status">
            第 {link.runs} 次手动核对 · {machines.length} 台匹配，0 台新增，0 台变更，0 台冲突，0 台失败。未写入业务数据。
          </p>
        )}
        <div>
          {machines.map(([a, d], i) => (
            <div key={d} className={'cn-map ' + (indexByFocus === i ? 'cn-highlight' : '')}>
              <span>
                EQ-10{i + 1}　→　JG-0{i + 1}
              </span>
              <div>
                <b>{d}</b>
                <span className="muted">　{a}</span>
              </div>
              {equipment ? (
                <button
                  className="link"
                  aria-label={'查看' + d + '档案'}
                  onClick={() => p.go('objects', 'JG-0' + (i + 1))}
                >
                  查看档案 <ArrowRight size={14} />
                </button>
              ) : (
                <span className="muted">档案入口已关闭</span>
              )}
            </div>
          ))}
        </div>
      </section>}
      {(info || preview) && (
        <div className="overlay">
          <section role="dialog" aria-modal="true" className="dialog ax-gap">
            <div className="between">
              <h2>{info ? info.name : '同步预览'}</h2>
              <button
                aria-label="关闭"
                onClick={() => {
                  setInfo(null)
                  show(false)
                }}
              >
                <X size={18} />
              </button>
            </div>
            {info ? (
              <>
                <div className="row">
                  <span className="tag">待接入</span>
                  {info.adapter}
                </div>
                <h3>拟读取范围</h3>
                <p>{info.scope}</p>
                <p className="muted">{info.note}</p>
              </>
            ) : (
              <>
                <p>
                  使用固定的设备样例核对 {machines.length}{' '}
                  个设备编号、名称及所属区域。不会访问企业内网，也不会改写设备、风险或隐患。
                </p>
                <div className="actions">
                  <button className="btn" onClick={() => show(false)}>
                    取消
                  </button>
                  <button
                    className="btn primary"
                    onClick={() => {
                      save({ ...link, runs: link.runs + 1 })
                      show(false)
                    }}
                  >
                    确认模拟同步
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
