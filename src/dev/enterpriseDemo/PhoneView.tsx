import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Monitor, Smartphone } from 'lucide-react'
import './phoneView.css'

function PhoneWindow({close}:{close:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Keep the original page mounted. The same-origin workbench already listens
  // for changes to the enterprise ledger made by another window.
  const [url] = useState(()=>window.location.href)
  useEffect(()=>{
    const modal = dialog.current
    modal?.showModal()
    return ()=>modal?.close()
  },[])
  return createPortal(
    <dialog ref={dialog} className="ax-phone" aria-label="手机视图"
      onCancel={event=>{event.preventDefault();close()}}>
      <div className="ax-phone-head">
        <strong><Smartphone size={18}/>手机视图</strong>
        <button className="btn small" onClick={close}><Monitor size={16}/>返回电脑视图</button>
      </div>
      <iframe src={url} title="现场工作台" />
      <p>与电脑视图共用本浏览器的业务台账。请先保存再返回。</p>
    </dialog>,document.body)
}

export default function PhoneView() {
  const [open,show] = useState(false)
  if (window.self!==window.top) return null
  return <>
    <button className="btn small ax-phone-launch" aria-haspopup="dialog" onClick={()=>show(true)}>
      <Smartphone size={15}/>手机视图
    </button>
    {open && <PhoneWindow close={()=>show(false)}/>}
  </>
}
