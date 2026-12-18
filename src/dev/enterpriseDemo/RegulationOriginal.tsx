import { useEffect, useRef, useState } from 'react'
import { Download, X } from 'lucide-react'
import { download, request, type Hit } from './regulationTools'
import './regulations.css'

export default function Original({hit,close}:{hit:Hit;close:()=>void}) {
  const [url,setUrl] = useState('')
  const [failed,setFailed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const page = hit.location.match(/PDF\s*(\d+)/)?.[1] || '1'
  const pdf = hit.format==='PDF'
  const file = hit.title + '-' + hit.version + '.' + hit.format.toLowerCase()
  useEffect(()=>{
    const ac = new AbortController()
    const modal = dialog.current
    modal?.showModal()
    let obj = ''
    request('/'+hit.code+'/original'+(hit.book_revision?'?revision='+encodeURIComponent(hit.book_revision):''),ac.signal).then(r=>r.blob()).then(b=>{
      if (!ac.signal.aborted) setUrl(obj=URL.createObjectURL(b))
    }).catch(()=>{if(!ac.signal.aborted)setFailed(true)})
    return ()=>{ ac.abort(); if(obj)URL.revokeObjectURL(obj); modal?.close() }
  },[hit.code])
  return <dialog className="reg-source" ref={dialog} onCancel={e=>{e.preventDefault();close()}}>
    <div className="between"><div><h2>{hit.title}</h2><p className="muted">{hit.version} · {hit.location}</p></div>
      <div className="row">
        {url && <button className="btn" onClick={()=>download(url,file)}><Download size={15}/>下载原件</button>}
        <button className="btn" onClick={close}><X size={16}/>关闭</button>
      </div>
    </div>
    {failed ? <p role="alert">原件未找到或校验未通过，暂时无法查看。</p> : !url ? <p>正在核对归档原件…</p> :
      pdf ? <iframe src={url+'#page='+page+'&zoom=88'} title="法规原件"/> :
      <p>此归档原件为 {hit.format} 文件，请下载后在本机查阅。正文副本及定位可在法规页查看。</p>}
  </dialog>
}
