import {useEffect,useRef,useState} from 'react'
import {Cloud,Laptop} from 'lucide-react'
import {loadAssistantModels,modelLabels,type AssistantModel,type ModelId} from './assistantSession'

const localOnly:AssistantModel[]=[{id:'local',label:modelLabels.local,available:true}]
export function useAssistantModels(){
  const [models,setModels]=useState(localOnly)
  const [error,setError]=useState('')
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    setError('')
    loadAssistantModels(controller.signal).then(rows=>{
      if(!controller.signal.aborted)setModels(rows)
    }).catch(()=>{
      if(controller.signal.aborted)return
      // Older workbench services can only process local turns.
      setModels(localOnly)
      setError('未连接到模型列表，暂时只能使用本地模型。')
    })
    return ()=>controller.abort()
  },[attempt])
  return {models,error,reload:()=>retry(n=>n+1)}
}

type PickerProps={models:AssistantModel[];selected:ModelId;disabled:boolean;onChoose:(id:ModelId)=>void}
export function AssistantModels({models,selected,disabled,onChoose}:PickerProps){
  const [pending,setPending]=useState<ModelId>()
  const dialog=useRef<HTMLDialogElement>(null)
  const target=models.find(m=>m.id===pending&&m.available)
  useEffect(()=>{
    const el=dialog.current
    if(!target||!el)return
    el.showModal()
    return ()=>el.close()
  },[target])
  function choose(value:string){
    const next=models.find(m=>m.id===value&&m.available)
    if(!next||next.id===selected||disabled)return
    if(next.id==='local')onChoose(next.id)
    else setPending(next.id)
  }
  return <>
    <label className={'axai-model'+(selected==='local'?'':' cloud')}>
      {selected==='local'?<Laptop aria-hidden/>:<Cloud aria-hidden/>}
      <select aria-label="选择模型" value={selected} disabled={disabled} onChange={e=>choose(e.target.value)}>
        {!models.some(m=>m.id===selected)&&<option disabled value={selected}>云端模型不可用</option>}
        {models.map(m=><option key={m.id} value={m.id} disabled={!m.available}
          title={m.reason}>{m.label}{m.available?'':' · '+(m.reason||'暂不可用')}</option>)}
      </select>
    </label>
    {target&&<dialog ref={dialog} aria-label="开启云端会话" className="axai-model-dialog" onCancel={()=>setPending(undefined)}>
      <h2><Cloud/>使用 {target.label}</h2>
      <p>将新建独立会话。旧对话、输入草稿、附件和当前业务对象都不会带入。</p>
      <p>提问时，火山方舟会收到你的问题、本次会话历史、检索到的候选原文和你在本次会话授权的企业资料片段。调用可能产生费用。</p>
      <div>
        <button type="button" onClick={()=>setPending(undefined)}>取消</button>
        <button type="button" disabled={disabled} className="axai-send" onClick={()=>{setPending(undefined);onChoose(target.id)}}>开启云端会话</button>
      </div>
    </dialog>}
  </>
}
