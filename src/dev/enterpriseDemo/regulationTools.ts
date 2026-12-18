import {workbenchApi} from './workbenchApi'
export interface Book {
  book_revision?: string; code: string; title: string; version: string; issuer: string; issue: string
  sector: string; state: string; start: string; end: string; format: string
  kind: string; role: string; region: string; first: string; restriction: string
}
export interface Section {
  id: string; text: string; article: string; location: string; complete: boolean
}
export type Hit = Book & Section
export type Stored = Pick<Hit,'title'|'id'|'article'|'version'|'location'>
export type Related = { group:string; id:string; title:string; word:string }

export async function request(path:string, signal?:AbortSignal, method:'GET'|'POST'='GET') {
  const response = await fetch(workbenchApi + '/library' + path, {method,
    credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', redirect:'error',
    headers:{'X-R6-Lab':'1'},
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(24000)]) : AbortSignal.timeout(24000)
  })
  if (!response.ok) {
    const error=await response.json().catch(()=>({}))
    throw Error((error.message||'暂时无法读取指定资料')+(error.retained?'，仍在使用上次校验通过的资料。':''))
  }
  return response
}

export const label = (h: Stored) => '《'+ h.title +'》'+ (h.article || h.location)
export const reference = (h: Hit) => [label(h), h.version, h.issuer, h.state,
  h.article && h.location, h.complete ? '' : '摘录，请核对原件', '效力及适用范围待核'].filter(Boolean).join(' · ')

export function recent(key:string):Stored[] {
  try {
    const xs:Stored[] = JSON.parse(localStorage.getItem('ax-law-' + key) || '[]')
    return xs.filter(x=>typeof x.id==='string' && typeof x.title==='string')
  } catch { return [] }
}

export function store(key:string, hits:Stored[]) {
  const items = hits.slice(0,80).map(({title,id,article,version,location})=>({title,id,article,version,location}))
  try { localStorage.setItem('ax-law-' + key, JSON.stringify(items)) } catch { /* Session only. */ }
  return items
}

export function download(url:string, name:string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

// RTF preserves Chinese and paragraph breaks in Word without uploading notes.
export function exportRtf(text:string) {
  const body = text.replace(/[\r]/g,'').replace(/[\\{}]/g,'\\$&').replace(/\n/g,'\\par\n')
    .replace(/[^\x00-\x7f]/g, c => {
      const n=c.charCodeAt(0)
      return '\\u'+(n>32767?n-65536:n)+'?'
    })
  const data = '{\\rtf1\\ansi\\uc1{\\fonttbl{\\f0\\fnil\\fcharset134 SimSun;}}\\f0\\fs24\\sa150 ' + body + '}'
  const url = URL.createObjectURL(new Blob([data], {type:'application/rtf'}))
  download(url, '法规核查与对照记录.rtf')
  setTimeout(()=>URL.revokeObjectURL(url), 30000)
}
