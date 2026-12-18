import React, { useLayoutEffect, useState } from 'react'
import { AppProvider, useApp } from '../../store/AppContext'
import { ProSceneWorkbenchPanel } from '../../components/ProAnalysisTools'
import { DEEP_SCENE_WORKBENCHES } from '../../data/enterpriseMapDemoData'
import type { ProToolKey } from '../../types/proDomain'

const methods: Array<[ProToolKey,string,string]> = [
  ['hazop','HAZOP 工艺偏差','scene-chem-r101'],
  ['fmea','FMEA 设备失效','scene-huasheng-dust'],
  ['loto','LOTO 能量隔离','scene-power-110kv'],
  ['control_compare','控制层级与整改方案比较','scene-huasheng-dust'],
  ['jsa','JSA 井下检修','scene-coal-1203'],
  ['bowtie','施工蝴蝶图','scene-build-tower'],
]

function Tools(){
  const [index,select]=useState(-1)
  const [tool,,id]=methods[index]||[]
  const scene=DEEP_SCENE_WORKBENCHES.find(x=>x.id===id && x.allApplicableTools.includes(tool))
  const {activeSceneId,activeToolKey,setActiveSceneId,setActiveToolKey,toast}=useApp()
  useLayoutEffect(()=>{
    if(scene){setActiveSceneId(id);setActiveToolKey(tool)}
  },[scene,id,tool,setActiveSceneId,setActiveToolKey])
  return <div className="pr-box pr-industry">
    <div className="row">{methods.map(([key,label],i)=>
      <button key={key} type="button" className={i===index?'btn primary small':'btn small'} aria-pressed={i===index} onClick={()=>select(i)}>{label}</button>)}</div>
    {index===-1?<p className="muted">请选择行业方法，查看对应的独立示范案例。</p>:scene?<div className="pr-facts">
        <h2>{scene.enterpriseName} · {scene.objectPath}</h2>
        <p>{scene.operatingCondition}</p>
        <p className="muted">独立行业案例 · 分析与产物保存在对应案例中，不写入一厂台账。</p>
      </div>:<p>未找到对应的行业分析资料。</p>}
    {toast&&<p role="status" className="pr-note">{toast}</p>}
    {scene&&activeSceneId===id&&activeToolKey===tool&&<ProSceneWorkbenchPanel key={id+'-'+tool} embeddedStudy/>}
  </div>
}
export default function ProfessionalStudy(){
  return <AppProvider><Tools/></AppProvider>
}
