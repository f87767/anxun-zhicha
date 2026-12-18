import React, { useState } from 'react'
import { ChevronDown, FilePlus2, FileSpreadsheet, Info, Undo2 } from 'lucide-react'
import type { Props } from './model'
import { company, today } from './model'
import './scopeReview.css'

const platforms = ['巡检通', '班组报']
type Sample = [number, number, string, string, boolean?]
function sample(month: number) {
  const lines: Sample[] =
    month === 10
      ? [
          [2, 0, '01', '卸料区通道标线磨损'],
          [2, 0, '01', '卸料区通道标线磨损'],
          [4, 1, '01', '冲压区工具架编号缺失'],
          [6, 1, '02', '砂轮机点检单漏签', true],
          [9, 0, '03', '吊具存放区标识松动'],
          [13, 1, '04', '装配台边缘护条破损'],
          [20, 0, '05', '待检区零件箱占用通道'],
          [28, 1, '06', '交接班表缺设备编号'],
        ]
      : month === 11
        ? [
            [3, 0, '01', '叉车检查表漏填班次', true],
            [8, 1, '02', '清洁工具放置越线', true],
            [22, 0, '03', '配件周转架标牌脱落', true],
            [26, 1, '04', '设备巡查表漏签', true],
          ]
        : [
            [1, 1, '01', '成品库通道临时堆物'],
            [3, 0, '02', '冲压区门锁扣松动'],
            [5, 0, '03', '设备铭牌字迹模糊'],
            [8, 1, '04', '作业区防护栏标记缺损'],
            [11, 0, '05', '搬运车辆台账缺日期', true],
            [14, 1, '06', '包装区地面有积水'],
            [17, 0, '07', '切割工位挡板固定件松动'],
          ]
  return lines.map(([day, source, n, title, done], i) => {
    const platform = platforms[source],
      id = 'WT-' + month + n
    return {
      key: platform + '/' + id,
      platform,
      id,
      title,
      date: '2026-' + month + '-' + String(day).padStart(2, '0'),
      status: done ? '已销号' : '未销号',
      month,
      row: i + 2,
      file: '一厂外部巡查_' + month + '月.xlsx',
    }
  })
}
type Line = ReturnType<typeof sample>[number]
function dedupe(rows: Line[]) {
  const groups = new Map<string, Line[]>()
  for (const row of rows) {
    const group = groups.get(row.key)
    if (group) group.push(row)
    else groups.set(row.key, [row])
  }
  return [...groups.values()]
}
export default function ScopeReview(_p: Props) {
  const [access, setAccess] = useState<'initial' | 'extra' | 'revoked'>('initial')
  const [platform, setPlatform] = useState('')
  const [status, setStatus] = useState('未销号')
  const [month, setMonth] = useState(0)
  const [expanded, setExpanded] = useState('')
  const [confirmed, confirm] = useState(false)
  const extra = access === 'extra'
  const allowed = extra ? [10, 11, 12] : [10, 11]
  const visible = allowed.flatMap(sample).filter((row) => row.date >= '2026-10-01' && row.date <= today)
  const matched = visible.filter(
    (row) => (!platform || row.platform === platform) && (!status || row.status === status),
  )
  const records = dedupe(matched)
  const details = records.filter(([r]) => !month || r.month === month)
  const unavailable = month === 12 && !extra
  const monthRows = visible.filter((r) => !month || r.month === month)
  function clear() {
    confirm(false)
    setMonth(0)
    setExpanded('')
  }
  return (
    <div className="page sc-page">
      <section className="panel pad sc-summary">
        <div className="between">
          <div>
            <div className="row">
              <h2>{company} · 外部台账核对</h2>
              <span className="tag blue">本地样例</span>
            </div>
            <p className="muted">按发现日统计 2026 年 10 月 1 日至 12 月 18 日 · 按平台和隐患编号去重</p>
          </div>
          {__R602_DEV__ && <a className="btn" href="?demo=enterprise&source=local#analysis/external">本地服务核对</a>}
          <button
            className={extra ? 'btn' : 'btn primary'}
            onClick={() => {
              setAccess(extra ? 'revoked' : 'extra')
              clear()
            }}
          >
            {extra ? (
              <>
                <Undo2 size={16} />
                收回补交授权
              </>
            ) : (
              <>
                <FilePlus2 size={16} />
                补交 12 月台账
              </>
            )}
          </button>
        </div>
        <div className="row sc-controls">
          <label>
            来源平台
            <select
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value)
                clear()
              }}
            >
              <option value="">全部平台</option>
              {platforms.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            状态精确匹配
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                clear()
              }}
            >
              <option value="">全部状态</option>
              <option>未销号</option>
              <option>已销号</option>
            </select>
          </label>
          <span className="muted">
            范围内 {visible.length} 行 · 命中 {matched.length} 行 · 去重后 {records.length} 条
          </span>
        </div>
        <div className="between">
          <span className="muted">本机核算完成 · {confirmed ? '已人工核对可见范围' : '范围待核对'} · 未交付正式结果</span>
          <button className="btn small" disabled={confirmed} onClick={() => confirm(true)}>确认当前可见范围</button>
        </div>
        <div className="sc-months">
          <button aria-pressed={!month} onClick={clear}>
            <span>当前可见</span>
            <strong>
              {records.length} <small>条</small>
            </strong>
            <span>覆盖 {allowed.length} 个月份</span>
          </button>
          {[10, 11, 12].map((m) => {
            const covered = allowed.includes(m)
            const count = records.filter(([row]) => row.month === m).length
            return (
              <button
                key={m}
                aria-pressed={month === m}
                onClick={() => {
                  setMonth(month === m ? 0 : m)
                  setExpanded('')
                }}
              >
                <span>
                  {m} 月{m === 12 ? ' · 截至 18 日' : ''}
                </span>
                {covered ? (
                  <>
                    <strong>
                      {count} <small>条</small>
                    </strong>
                    <span>{count ? '已覆盖' : '已覆盖 · 筛选后为零'}</span>
                  </>
                ) : (
                  <>
                    <strong className="sc-unknown">未知</strong>
                    <span>无可用资料</span>
                  </>
                )}
              </button>
            )
          })}
        </div>
        <p role="status" className="sc-info">
          <Info size={16} />
          {access === 'initial'
            ? '12 月无可用资料，企业全量未知。'
            : extra
              ? '补交扩大了可见范围，不能据此判断企业隐患增加。'
              : '补交授权已收回，12 月恢复未知。不能据此判断企业隐患减少。'}
        </p>
      </section>
      <section className="panel sc-sheet">
        <div className="between">
          <h2>
            {month ? month + ' 月' : '当前可见'}明细{!unavailable ? ' · ' + details.length + ' 条' : ''}
          </h2>
          <span className="muted">仅核对虚构样例，不改本地台账，不涉及真实授权或模型调用。</span>
        </div>
        {details.length ? (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>发现日</th>
                  <th>平台 / 隐患编号</th>
                  <th>问题描述</th>
                  <th>状态</th>
                  <th>原表位置</th>
                </tr>
              </thead>
              <tbody>
                {details.map((group) => {
                  const row = group[0],
                    open = expanded === row.key
                  return (
                    <React.Fragment key={row.key}>
                      <tr className="sc-data">
                        <td>{row.date}</td>
                        <td>
                          {row.platform} · {row.id}
                        </td>
                        <td>{row.title}</td>
                        <td>
                          <span className={'tag ' + (row.status === '已销号' ? 'green' : 'orange')}>
                            {row.status}
                          </span>
                        </td>
                        <td>
                          <button
                            className="link"
                            aria-expanded={open}
                            onClick={() => setExpanded(open ? '' : row.key)}
                          >
                            第 {group.map((r) => r.row).join('、')} 行<ChevronDown size={14} />
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={5}>
                            <div className="sc-source">
                              <b>
                                <FileSpreadsheet size={15} /> {row.file} · 排查记录表
                              </b>
                              {group.map((r) => (
                                <p key={r.row}>
                                  第 {r.row} 行　{r.date}　{r.platform}　{r.id}　{r.title}　{r.status}
                                </p>
                              ))}
                              {group.length > 1 && (
                                <p className="muted">平台与隐患编号相同，合计计入 1 条。</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="sc-empty">
            {unavailable ? (
              '12 月缺少可用台账，数量未知。'
            ) : (
              <>
                该范围已有台账，共 {monthRows.length} 行，当前条件匹配 0 行。　
                <button
                  className="link"
                  onClick={() => {
                    setPlatform('')
                    setStatus('')
                    setExpanded('')
                  }}
                >
                  清除条件查看原行
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
