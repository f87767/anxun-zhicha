import {useEffect,useState} from 'react'
import {Check,ChevronRight,LoaderCircle,Scale,Sparkles} from 'lucide-react'
import {request,type Grant,type Progress} from './assistantSession'
import './queryProgress.css'

export type PendingQuestion = {id:string; question:string; started:number; law:boolean; grant?:Grant}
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

function Steps({data}:{data:Progress}){
  const {stage,law,law_count,count,law_title,article}=data
  const found=stage!=='search'
  const written=stage==='verifying'||stage==='done'
  const finished=stage==='done'
  let result=count?'已找到 '+count+' 处资料依据':'本次未找到可引用的资料'
  if(law)result=law_count?'已找到 '+law_count+' 处法规依据':'本次未找到可引用的法规原文'
  const title=law_title?(law_title.startsWith('《')?law_title:'《'+law_title+'》')+(article||''):''
  return <ol className="qp-steps">
    <li className="done"><Check/><div>{law?'已识别法规问题，确定资料检索范围':'已确认问题和本次会话的资料范围'}</div></li>
    <li className={found?'done':'current'}>
      {found?<Check/>:<LoaderCircle/>}
      <div>{found?result:law?'正在检索法规与相关条款':'正在查找相关资料'}
        {found&&title&&<div className="qp-title">{title}{law_count>1?' 等':''}</div>}
      </div>
    </li>
    {found&&law_count>0&&<li className="done"><Check/><div>已定位 {law_count} 处原文，保留出处与版本</div></li>}
    {found&&<li className={written?'done':'current'}>
      {written?<Check/>:<LoaderCircle/>}
      <div>{written?'已整理答复':stage==='waiting'?'正在等待生成答复':law_count?'正在结合条文整理答复':'正在整理答复'}</div>
    </li>}
    {written&&<li className={finished?'done':'current'}>
      {finished?<Check/>:<LoaderCircle/>}
      <div>{!finished?'正在核对本轮资料与引用位置':!count?'答复已生成，未附原文依据':law_count?'已核对法规原文及出处':'已完成本轮资料核对'}</div>
    </li>}
  </ol>
}

// Read only the running turn's status. The original POST owns the answer and any error.
export function Processing({pending}:{pending:PendingQuestion}){
  const [progress,setProgress]=useState<Progress>()
  const [delayed,setDelayed]=useState(false)
  const [received,acknowledge]=useState(false)
  const {id,grant,started}=pending
  useEffect(()=>{
    if(!grant)return
    let timer=0
    const channel=new AbortController()
    async function poll(){
      try{
        const signal=AbortSignal.any([channel.signal,AbortSignal.timeout(4800)])
        const result=await request(grant,'/assistant?progress=1','GET',undefined,signal)
        if(channel.signal.aborted)return
        if(result.progress?.id===id){
          setProgress(result.progress)
          setDelayed(false)
        }else if(!('progress' in result)){
          acknowledge(result.pending===true)
          return
        }
      }catch{
        if(channel.signal.aborted)return
        setDelayed(true)
        setProgress(undefined)
      }
      timer=window.setTimeout(poll,1100)
    }
    timer=window.setTimeout(poll,180)
    return ()=>{channel.abort();clearTimeout(timer)}
  },[id,grant])
  return <div className="qp-running" data-testid="busy-status-banner" role="status">
    <div className="qp-heading"><Sparkles/>华文安典正在处理<Elapsed started={started}/></div>
    {progress?<Steps data={progress}/>:<div className="qp-line"><LoaderCircle/>
      {delayed?'暂时无法更新进度，正在等待本次答复':!grant?'正在建立本次会话':
       received?(pending.law?'已收到问题，正在查询法规并整理答复':'已收到问题，正在整理答复'):
       pending.law?'正在等待法规查询结果':'正在等待答复'}</div>}
  </div>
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
