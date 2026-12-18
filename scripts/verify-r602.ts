// Local invariants only. The browser suite compares actual service receipts to the kit.
import assert from 'node:assert/strict'
import { batches, makePlan, validateReceipt, ServiceError } from '../src/dev/enterpriseDemo/service/contract.ts'

const limits = {maxFiles: 2, maxTaskFiles: 5, maxFileBytes: 4, maxTaskBytes: 8}
let next = 0
const all = [0,2,5,2,3,1,0].map((n,i)=>new File(['x'.repeat(n)], i+'.txt'))
const work = batches(all, limits, [{bytes: 3,read_state: 'text'}], ()=>String(++next))
assert.deepEqual(work.queue.map(b=>b.entries.map(e=>e.index)), [[0,1],[3,5]])
assert.equal(work.queue[0].entries[0].file,all[0])
assert.match(work.status[2],/大小限制/)
assert.match(work.status[4],/任务总大小/)
assert.match(work.status[6],/任务件数/)
const options={entities:['测试主体'], tables:['t'], dateFields:['发现日期'], specialties:['机电'],
  statuses:['复核'], platforms:['甲'], keys:[['来源平台','隐患编号']], columns:['隐患编号','原文位置']}
const s={task_id:'test',snapshot_id:'current',scope:'external_readonly',files:[{file_id:'v'}], options}
const c={entity:'测试主体',date:'发现日期',specialty:'机电',start:'2027-12',end:'2028-02',
  states:['复核'], platforms:['甲'], key:options.keys[0]}
for (const invalid of [{start:'2027-12-11'},{end:'2024-01'},{end:'2031-08'},{states:[]},{states:['复核','其他']},
  {platforms:['乙']},{specialty:'通风'},{entity:'其他'},{key:['隐患编号']},{date:'检查日期'}]) {
  assert.equal(makePlan(s,{...c,...invalid}).plan,undefined)
}
const {plan} = makePlan(s,c)
assert.deepEqual(plan.months,['2027-12','2028-01','2028-02'])
assert.deepEqual(plan.filters.map(x=>x.values),[['机电'],['复核'],['甲']])
assert.deepEqual(plan.display_columns,['隐患编号'])
assert.equal('user_confirmed' in plan,false)
const row={file:'v', month:'2027-12', location:'$[0]', key:'k', values:['2027-12-03'],index:0}
const receipt={id:'r',task_id:'test',snapshot_id:'current',rows:[row],visible_total:1,comparable:false,
  months:[{month:'2027-12',value:1},{month:'2028-01',value:0,reason:'已覆盖'},{month:'2028-02',value:null,reason:'无依据'}]}
assert.equal(validateReceipt(s,plan,receipt),receipt)
const unknown={...receipt,rows:[],visible_total:null,months:plan.months.map(month=>({month,value:null,reason:'无依据'}))}
assert.equal(validateReceipt(s,plan,unknown).visible_total,null)
for (const flaw of [{task_id:'other'},{snapshot_id:'expired'},{rows:[]},{rows:[{...row,file:'removed'}]},
  {visible_total:2},{rows:[{...row,added:true}]},{rows:[{...row,values:['2027-11-01']}]},
  {rows:[row,row],visible_total:2,months:[{month:row.month,value:2},...receipt.months.slice(1)]},
  {months:receipt.months.map(m=>({...m,reason:''}))},{...unknown,visible_total:0}]) {
  assert.throws(()=>validateReceipt(s,plan,{...receipt,...flaw}),ServiceError)
}
console.log('PASS batch limits, filter binding, exact whole months, current receipts, unknown vs zero and revoked sources')
