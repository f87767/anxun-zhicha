// Contract fixtures only. No model, HTTP or browser behavior is simulated here.
import assert from 'node:assert/strict'
import { anchorSource, checkedReport, enabledProducts } from '../src/dev/enterpriseDemo/service/control.ts'
import { ServiceError } from '../src/dev/enterpriseDemo/service/contract.ts'

assert.deepEqual(enabledProducts([]),[])
assert.deepEqual(enabledProducts(['Q']),[])
assert.deepEqual(enabledProducts(['R']),['R'])
assert.deepEqual(enabledProducts(['H','Q']),['H'])
assert.deepEqual(enabledProducts(['R','Q','H']),['H','R'])

const file = {file_id:'F1', name:'fixture.txt', revision:'version-1', sha256:'a'.repeat(64)}
const table = {file_id:'F2', name:'fixture.json', revision:'version-2', sha256:'b'.repeat(64)}
const receipt = {task_id:'session', snapshot_id:'first', model_requests:0}
const snapshot = {...receipt, scope:'temporary', controlAnalysis:true,
  files:[{...file,tables:[]},{...table,tables:[{id:'T',label:'$["records"]'}]}]}
const parts = Array.from({length:9},(_,i)=>({location:'第 '+(i+1)+' 行',text:'段落编号 '+(i+1)}))
const line = {...file,id:'r1',role:'rule',location:parts[6].location, line:7,excerpt:parts[6].text}
const values = {设备:'测试夹具',数量:10}
const row = {...table,id:'r2',role:'asset',index:18,table_id:'T',location:'$["records"][18]',excerpt:JSON.stringify(values)}
const candidate = {id:'test',control:'测试',effect:'用途待核',reason:'待核对',basis:'documented',state:'pending',evidence:['r1','r2']}
const analysis = {
  status:'ready',summary:'示例待核',question:'示例问题',owner:'测试主体',site:'区',code:'示例代号',machine:'测试夹具',
  mode:'试验',observation:'观察',event:'待核',consequence:'待核',next:'查证',document_status:'draft',
  current_test:'unknown',effectiveness:'unconfirmed',risk_basis:'unknown',
  citations:[line,row],candidates:[candidate],limitations:['测试数据'],method:'revalidated',model_requests:0,
}
const ok = {...receipt, analysis}
assert.equal(checkedReport(snapshot,ok),analysis)
const individual={...analysis,document_status:'unknown',candidates:[
  {...candidate,basis:'inferred',document_status:'official'},
  {...candidate,id:'second',basis:'suggestion',document_status:'unknown',evidence:['r2']},
]}
assert.equal(checkedReport(snapshot,{...receipt,analysis:individual}),individual)
assert.equal(checkedReport(snapshot,{...receipt,analysis:null}),null)
for (const status of ['clarify','unavailable','insufficient']) {
  const report={...analysis,status,candidates:[],citations:[],document_status:'unknown',method:'source_only'}
  assert.equal(checkedReport(snapshot,{...receipt,analysis:report}),report)
  assert.throws(()=>checkedReport(snapshot,{...receipt,analysis:{...analysis,status}}),ServiceError)
}
for (const change of [{task_id:'other'},{snapshot_id:'revoked'},{scope:'external_readonly'},
  {controlAnalysis:false},{files:snapshot.files.slice(0,1)}]) {
  assert.throws(()=>checkedReport({...snapshot,...change},ok),ServiceError)
}
for (const change of [{effectiveness:'confirmed'},{owner:''},{model_requests:-1},{citations:[row,row]},
  {citations:[{...line,revision:'stale'},row]},{citations:[line,{...row,table_id:'missing'}]},
  {candidates:[{...candidate,evidence:['missing']}]},{candidates:[{...candidate,evidence:['r2']}]},
  {candidates:[{...candidate,document_status:'unsupported'}]},
  {candidates:[{...candidate,basis:'inferred',document_status:'official',evidence:['r2']}]},
  {candidates:[candidate,candidate]},{candidates:[{...candidate,state:'closed'}]}]) {
  assert.throws(()=>checkedReport(snapshot,{...receipt,analysis:{...analysis,...change}}),ServiceError)
}
const body = {...file,parts}
const view = anchorSource(line,body)
assert.equal(view.anchor,parts[6].text)
assert.ok(view.before.includes(parts[5].text) && view.after.includes(parts[7].text))
for (const defect of [{sha256:'f'.repeat(64)},{revision:'old'},{location:'第 6 行'},{excerpt:'伪造'}]) {
  assert.throws(()=>anchorSource({...line,...defect},body),ServiceError)
}
const data = {...table,rows:[{index:18,values}],locator:'$["records"]',table_id:'T'}
assert.deepEqual(JSON.parse(anchorSource(row,data).anchor),values)
for (const defect of [{index:17},{file_id:'F1'},{table_id:'U'},{location:'$["records"][0]'},{excerpt:'{}'}]) {
  assert.throws(()=>anchorSource({...row,...defect},data),ServiceError)
}
console.log('PASS product filters, task/snapshot binding, source/version/digest checks, text anchors, row anchors and unsupported claims')
