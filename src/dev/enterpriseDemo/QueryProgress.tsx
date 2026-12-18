import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,ChevronRight,LoaderCircle,Scale,Sparkles} from 'lucide-react'
import {GrantError,request,type Grant,type Progress,type Turn} from './assistantSession'
import './queryProgress.css'

export type PendingQuestion = {id:string; question:string; started:number; grant?:Grant}
function Elapsed({started}:{started:number}){
  const [seconds,set]=useState(0)
  useEffect(()=>{
    const tick=()=>set(Math.max(0,Math.floor((Date.now()-started)/1000)))
    tick()
    const timer=window.setInterval(tick,1000)
    return ()=>clearInterval(timer)
  },[started])
  return <span className="qp-time" aria-hidden="true">已用 {seconds} 秒</span>
}

function lookupStatus(data:Progress){
  const {stage,kind,inventory_count:n,law,law_count,count}=data
  const searching=stage==='search'
  switch(kind){
    case 'catalog':return searching?'正在查询本机资料目录':'已查询本机资料目录'+(n==null?'':'，匹配 '+n+' 项登记')
    case 'files':return searching?'正在核对本次授权文件':'已核对本次授权文件'+(n==null?'':'，共 '+n+' 份')
    case 'citations':return searching?'正在统计上一轮实际引用':'已统计上一轮实际引用'
    case 'selection':return searching?'正在查找指定资料':'已核对检索条件，需要确认文件或条款'
  }
  if(searching)return law?'正在检索法规与相关条款':'正在查找相关资料'
  if(law_count)return '已找到 '+law_count+' 处法规依据'
  if(count)return '已找到 '+count+' 处资料依据'
  return law?'法规原文检索完成 · 0 处匹配':'本轮未附资料原文'
}

const toolLabels={
  search_archive:'法规原文检索',count_catalog:'资料目录统计',list_uploads:'授权文件清单',
  inspect_citations:'上轮引用统计',read_workspace:'工作台资料查阅',
}

function configurationLabel({backend,model_label}:Progress){
  // Earlier workbench turns with a tool name came from the local-only assistant.
  const location=model_label&&['本地 Lite','云端 Lite','云端 Pro'].includes(model_label)?'（'+model_label+'）':
    backend==='cloud'?'（云端）':backend==='local'||backend===undefined?'（本地）':''
  return '华文安典已配置'+location
}

function Steps({data}:{data:Progress}){
  const {stage,law,law_count,count,law_title,article,kind,reasoning_tokens}=data
  if(stage==='selecting')return <ol className="qp-steps">
    <li className="done"><Check/><div>已检索原文，找到 {data.candidate_count} 处候选依据</div></li>
    <li className="current"><LoaderCircle/><div>华文安典正在核对相关性和适用范围</div></li>
  </ol>
  if(stage==='planning')return <ol className="qp-steps">
    <li className="current"><LoaderCircle/><div>华文安典正在理解问题并选择资料工具</div></li>
  </ol>
  const tool=data.tool&&toolLabels[data.tool]
  const found=stage!=='search'
  const written=stage==='verifying'||stage==='done'
  const finished=stage==='done'
  const bodyQuery=!kind||kind==='answer'
  const generating=stage==='waiting'?'正在等待生成答复':
    stage==='starting'?'正在等待华文安典响应':
    stage==='thinking'?'华文安典正在思考':law_count?'正在结合条文整理答复':'正在整理答复'
  const title=law_title?(law_title.startsWith('《')?law_title:'《'+law_title+'》')+(article||''):''
  return <ol className="qp-steps">
    <li className="done"><Check/><div>{tool?configurationLabel(data)+' · '+tool:
      law&&bodyQuery?'已识别法规问题，确定资料检索范围':'已确认问题和本次会话的资料范围'}</div></li>
    <li className={found?'done':'current'}>
      {found?<Check/>:<LoaderCircle/>}
      <div>{lookupStatus(data)}
        {found&&title&&<div className="qp-title">{title}{law_count>1?' 等':''}</div>}
      </div>
    </li>
    {found&&law_count>0&&<li className="done"><Check/><div>已定位 {law_count} 处原文，保留出处与版本</div></li>}
    {written&&(reasoning_tokens??0)>0&&<li className="done"><Check/><div>思考已完成 · {reasoning_tokens} tokens</div></li>}
    {found&&<li className={written?'done':'current'}>
      {written?<Check/>:<LoaderCircle/>}
      <div>{written?'已整理答复':generating}</div>
    </li>}
    {written&&bodyQuery&&count>0&&<li className={finished?'done':'current'}>
      {finished?<Check/>:<LoaderCircle/>}
      <div>{!finished?'正在核对本轮资料与引用位置':law_count?'已核对法规原文、位置和版本':'已完成本轮资料核对'}</div>
    </li>}
  </ol>
}

// The progress endpoint returns only the last 260 characters. Never start from a
// truncated suffix or guess missing text. The verified POST always supplies the rest.
function extendPreview(before:string,next:string) {
  if(next.startsWith(before)&&(before||Array.from(next).length<260))return next
  if(!before||Array.from(next).length<260)return before
  for(let n=Math.min(before.length,next.length);n>=32;n--){
    if(before.endsWith(next.slice(0,n)))return before+next.slice(n)
  }
  return before
}

function plainAnswer(text:string){
  // Plain text only until the normal, verified Markdown view takes over.
  return text.replace(/\[E\d*\]?/gi,'').replace(/^(?:#{1,6}|>)\s*/gm,'')
    .replace(/\*\*|__|`/g,'').replace(/^[ \t]*[-*] /gm,'• ')
    .replace(/^[ \t]*\|[ :|\-]+\|[ \t]*$/gm,'')
    .replace(/^\|(.+)\|[ \t]*$/gm,(_,line:string)=>line.split('|').map(v=>v.trim()).filter(Boolean).join(' · '))
    .replace(/\n{2,}/g,'\n').trim()
}

function useTyping(text:string,complete:boolean,skip:boolean){
  const chars=useMemo(()=>Array.from(text),[text])
  const [count,setCount]=useState(0)
  const cursor=useRef(0)
  useEffect(()=>{
    if(skip||cursor.current>=chars.length)return
    // Carry the cursor across network packets and the final response. Longer
    // answers catch up gradually, without making the user wait a second per line.
    const speed=complete?Math.min(64,Math.max(34,(chars.length-cursor.current)/5.5)):34
    let frame=0,credit=0,previous=performance.now()
    function tick(now:number){
      credit+=Math.min(65,Math.max(0,now-previous))*speed/1000
      previous=now
      const step=Math.min(6,Math.floor(credit))
      if(step){
        cursor.current=Math.min(chars.length,cursor.current+step)
        credit-=step
        setCount(cursor.current)
      }
      if(cursor.current<chars.length)frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(frame)
  },[chars,complete,skip])
  return {visible:skip?text:chars.slice(0,count).join(''),finished:complete&&(skip||count>=chars.length)}
}

type ProcessingProps={pending:PendingQuestion;completed?:Turn;onFinish:()=>void;onStop:()=>void}
// Only the original POST can commit the final answer.
export function Processing({pending,completed,onFinish,onStop}:ProcessingProps){
  const [progress,setProgress]=useState<Progress>()
  const [preview,setPreview]=useState('')
  const [skip,setSkip]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [delayed,setDelayed]=useState(false)
  const [received,acknowledge]=useState(false)
  const {id,grant,started}=pending
  const status=completed?.progress??progress
  const {visible,finished}=useTyping(plainAnswer(completed?.answer??preview),!!completed,skip)
  useEffect(()=>{if(finished)onFinish()},[finished,onFinish])
  useEffect(()=>{
    if(!grant||completed)return
    let timer=0
    const channel=new AbortController()
    async function poll(){
      try{
        const signal=AbortSignal.any([channel.signal,AbortSignal.timeout(4800)])
        const result=await request(grant,'/assistant?progress=1&preview='+encodeURIComponent(id),'GET',undefined,signal)
        if(channel.signal.aborted)return
        if(result.progress?.id===id){
          const data:Progress=result.progress
          setProgress(data)
          const part=data.preview
          if(data.stage==='writing'&&part)setPreview(before=>extendPreview(before,part))
          setDelayed(false)
        }else{
          acknowledge(result.pending===true)
        }
      }catch(e){
        if(channel.signal.aborted)return
        if(e instanceof GrantError){setPreview('');setProgress(undefined);return}
        setDelayed(true)
      }
      timer=window.setTimeout(poll,300)
    }
    timer=window.setTimeout(poll,180)
    return ()=>{channel.abort();clearTimeout(timer)}
  },[id,grant,completed])
  return <>
    <div className="qp-running" data-testid={completed?undefined:'busy-status-banner'} role="status">
      <div className="qp-heading"><Sparkles/>{completed?'华文安典已生成答复':'华文安典正在处理'}
        {completed&&status?<span className="qp-time">用时 {(status.elapsed_ms/1000).toFixed(1)} 秒</span>:<Elapsed started={started}/>}
      </div>
      {status&&(!delayed||completed)?<Steps data={status}/>:<div className="qp-line"><LoaderCircle/>
        {delayed?'暂时无法更新进度，正在等待本次答复':!grant?'正在建立本次会话':
         received?'已收到问题，正在等待处理进度':'正在等待答复'}</div>}
    </div>
    {visible&&<div className="qp-preview" aria-live="off">
      <strong><Sparkles/>{completed?'正在逐字显示':skip?'生成完成后将显示全文':'答复生成中'}</strong>
      <p>{visible}</p>
    </div>}
    <div className="qp-controls">
      {!completed&&<button disabled={!grant} onClick={onStop}>停止处理</button>}
      {visible&&!skip&&<button className="qp-skip" onClick={()=>setSkip(true)}>立即显示全文</button>}
    </div>
  </>
}

export function ProcessRecord({data}:{data:Progress}){
  return <details className="qp-history">
    <summary><ChevronRight/>查看处理过程<span>用时 {(data.elapsed_ms/1000).toFixed(1)} 秒</span></summary>
    <Steps data={data}/>
  </details>
}

// Direct catalogue queries are not inference. Only show the operation actually in flight.
export function LibraryProgress({text}:{text:string}){
  const [start]=useState(Date.now)
  return <div className="panel qp-library" role="status">
    <div className="qp-heading"><Scale/>华文安典正在处理<Elapsed started={start}/></div>
    <div className="qp-line"><LoaderCircle/>{text}</div>
  </div>
}
