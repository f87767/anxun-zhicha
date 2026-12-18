import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { putOriginal } from './Documents'
import { today, type Props } from './model'

// The only copy belongs to the user's private file collection. Check sheets refer
// to its ID. No model invocation, public evidence or automatic classification.
export function PhotoPicker({ p, choose, label='现场照片', busy }: {
  p: Props; choose: (id: string) => void; label?: string; busy?: (pending:boolean)=>void
}) {
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef({p,choose})
  latest.current = {p,choose}
  const [pending, setPending] = useState(false)
  async function pick(file?: File) {
    if (!file || pending) return
    if (!/\.(jpe?g|png|webp)$/i.test(file.name) || !file.size || file.size > 20 * 1024 * 1024) {
      p.toast('请选择 20 MB 以内的 JPG、PNG 或 WebP 图片')
      return
    }
    setPending(true)
    busy?.(true)
    try {
      const bitmap = await createImageBitmap(file)
      bitmap.close()
      if (!input.current) return
      const id = 'P-' + crypto.randomUUID()
      const saved = await putOriginal(id, file)
      if (!input.current) return
      latest.current.p.setDocs([{ id, kind: 'mine', uploaded: true, filename: file.name, name: file.name,
        code: '', version: '', date: today, industry: '工贸', status: '个人', body: '' }, ...latest.current.p.docs])
      latest.current.choose(id)
      p.toast(saved ? '已保存至我的文件，仅供人工核对' : '照片仅本页可用，刷新后无法查看')
    } catch {
      p.toast('图片无法读取，请重新选择')
    } finally {
      setPending(false)
      busy?.(false)
    }
  }
  return (
    <>
      <input hidden ref={input} type="file" aria-label={'选择'+label}
        accept="image/jpeg,image/png,image/webp" onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          void pick(file)
        }} />
      <button type="button" className="btn small" disabled={pending} onClick={() => input.current?.click()}>
        <Camera size={15} />{pending ? '读取中…' : '拍照或选图'}
      </button>
    </>
  )
}
