"""Opt-in end-to-end check using the R6-02 synthetic kit and loopback lab only."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os, sys, json, re

root = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
shots = out/'screens'
shots.mkdir(parents=True,exist_ok=True)
samples = root/'handoff'/'samples'
front = 'http://127.0.0.1:%d/' % int(os.getenv('R602_PORT','5175'))
base = front+'?demo=enterprise'
lab = 'http://127.0.0.1:%d/r6/v1' % int(os.getenv('R602_API_PORT','18112'))
records, errors, responses = [], [], []
seven = sorted((samples/'inventory').iterdir(), key=lambda f: ('副本' in f.name, f.name))
batch = sorted((root/'batch36').iterdir())
assert len(seven)==7 and len(batch)==36 and len([f for f in seven if not f.stat().st_size])==1
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('DEMO_CHROMIUM') or None)
    def page():
        p = browser.new_page(locale='zh-CN',viewport={'width':1400,'height':920})
        p.set_default_timeout(5500)
        p.on('dialog',lambda d:d.accept())
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.on('request',lambda r: errors.append('unexpected request') if r.url.startswith(('http:','https:')) and not r.url.startswith((front,lab+'/')) else None)
        p.on('response',lambda r: responses.append((r.request.method,r.url.split('/')[-1],r.status)) if r.url.startswith(lab+'/') else None)
        return p
    def btn(name,scope=None):
        return (scope or p).get_by_role('button',name=name,exact=True)
    def nav(name):
        p.locator('.ax-nav').get_by_text(name,exact=True).first.click()
    def tid(name):
        return p.get_by_test_id(name)
    def shot(name,full=False):
        p.screenshot(path=shots/(name+'.png'),full_page=full)
    def idle():
        expect(p.locator('.rc')).to_have_attribute('aria-busy','false',timeout=20000)
        alert=p.locator('.rc [role=alert]')
        if alert.count():
            raise AssertionError(alert.inner_text())
    def record(name,values):
        row=dict(step=name, task=tid('task-id').inner_text(),snapshot=tid('snapshot-id').inner_text(),values=values)
        records.append(row)
        (out/'service.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),'utf8')
        print(name,values,flush=True)
        assert '晋安精工' not in p.locator('body').inner_text()
        assert not p.evaluate("() => JSON.stringify([localStorage,sessionStorage]).includes(document.querySelector('[data-testid=task-id]').innerText)")
        return row
    def upload(files):
        p.get_by_label('授权文件',exact=True).set_input_files(files)
        expect(tid('service-receipt')).to_have_count(0)
        btn('授权并提交').click()
    def submit(files,n):
        upload(files)
        idle()
        expect(tid('service-file')).to_have_count(n)
    def counts(name,expected):
        actual=tid('service-counts').locator('strong').all_inner_texts()
        assert actual==list(map(str,expected)),actual
        return record(name,actual)
    def file(name):
        return tid('service-file').filter(has=p.locator('b').filter(has_text=name))
    def close():
        btn('关闭任务').click()
        idle()
        expect(tid('task-id')).to_have_count(0)
        expect(tid('service-file')).to_have_count(0)
        expect(tid('service-receipt')).to_have_count(0)
    def mobile(name):
        p.set_viewport_size({'width':390,'height':844})
        p.wait_for_timeout(200)
        shot(name,True)
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"), 'mobile overflow'
        p.set_viewport_size({'width':1400,'height':920})
    def check_inventory():
        p.goto(base+'#config')
        btn('仅基础功能').click()
        nav('资料盘点')
        p.get_by_role('link',name='本地服务核对').click()
        btn('新建盘点任务').click()
        expect(p.locator('.ax-nav')).not_to_contain_text('外部台账核对')
        idle()
        # Preserve Chromium's multipart encoder. Drop only the first *response*
        # after all bytes are delivered, then check the server's replay flag.
        p.evaluate("""() => {
          const send = window.fetch
          window.fetch = async (...args) => {
            const response = await send(...args)
            if (response.ok && response.url.endsWith('/files')) {
              window.fetch=send
              await response.blob()
              throw new TypeError("Dropped test receipt")
            }
            return response
          }
        }""")
        upload(seven)
        expect(btn('重试未确认批次')).to_be_visible()
        expect(tid('service-counts')).to_have_count(0)
        with p.expect_response(lambda r:r.url.endswith('/files')) as got:
            btn('重试未确认批次').click()
        idle()
        assert got.value.json()['replayed'] is True
        counts('仅基础功能，7 件丢回执重试',[7,6,5,1,1,6])
        shot('01-inventory',True)
        for word in ('V3.0','V4.0','版本候选','未见2026-10','正文可读'):
            expect(p.locator('.rc')).to_contain_text(word)
        for name,word in [('正式版','V3.0'),('草案.md','V4.0'),('附件二.txt','附件二'),('叉车','11')]:
            btn('回看来源',file(name)).click()
            idle()
            expect(p.get_by_role('dialog')).to_contain_text(word)
            if name=='附件二.txt':
                shot('02-source')
            btn('关闭来源').click()
        btn('撤回',file('点检文件_副本')).click()
        idle()
        counts('撤回副本',[6,5,5,0,1,5])
        expect(p.locator('body')).not_to_contain_text('点检文件_副本')
        expect(file('正式版')).to_have_count(1)
        mobile('03-mobile')
        submit([seven[-1]],7)
        counts('主动补交副本',[7,6,5,1,1,6])
        close()
        btn('新建盘点任务').click()
        idle()
        submit(list(reversed(seven)),7)
        counts('反序收件',[7,6,5,1,1,6])
        close()
        btn('新建盘点任务').click()
        idle()
        start=len(responses)
        submit(batch,36)
        uploads=[x for x in responses[start:] if x==('POST','files',200)]
        assert len(uploads)==5,uploads
        expect(p.locator('.rc')).to_contain_text('33 种文件内容')
        expect(tid('service-file').filter(has_text='解析失败')).to_have_count(1)
        expect(tid('service-file').filter(has_text='空文件')).to_have_count(1)
        actual=tid('service-counts').locator('strong').all_inner_texts()
        assert actual[0]=='36' and actual[3:5]==['3','1']
        record('36 件跨 5 批，33 种内容，1 份解析失败',actual)
        p.evaluate('scrollTo(0,0)')
        shot('04-batches')
        submit([dict(name='oversize.txt',mimeType='text/plain',buffer=b'a'*2097153)],36)
        expect(p.locator('.rc')).to_contain_text('超出服务大小限制，未提交')
        close()
        p.goto(base+'&source=local#analysis/external')
        expect(p.locator('body')).to_contain_text('当前入口不可用')
        expect(tid('service-counts')).to_have_count(0)

    def denied_or_closed():
        # Use only temporary tasks from this run. No credentials in saved output.
        for status in [403,410]:
            if status==403:
                p.goto(base+'&source=local#inventory')
            else:
                btn('重新连接').click()
            with p.expect_response(lambda r:r.url==lab+'/tasks') as created:
                btn('新建盘点任务').click()
            idle()
            submit([seven[1]],1)
            task=created.value.json()
            assert task['task_id']==tid('task-id').inner_text()
            snap=tid('snapshot-id').inner_text()
            def release():
                r=p.request.delete(lab+'/tasks/'+task['task_id'],headers={
                    'X-R6-Lab':'1','X-Snapshot-ID':snap,
                    'Authorization':'Bearer '+task['access_token']})
                assert r.ok
            if status==410:
                release()
            else:
                def denied(route):
                    route.continue_(headers={k:v for k,v in route.request.headers.items() if k.lower()!='authorization'})
                p.route(lab+'/tasks/*/inventory',denied,times=1)
            with p.expect_response(lambda r:r.url.endswith('/inventory')) as req:
                btn('按授权刷新').click()
            assert req.value.status==status
            expect(p.locator('.rc [role=alert]')).to_contain_text('授权已失效' if status==403 else '已关闭或过期')
            expect(tid('task-id')).to_have_count(0)
            expect(tid('service-counts')).to_have_count(0)
            expect(p.locator('body')).not_to_contain_text(seven[1].name)
            if status==403:
                release()
        print('PASS permission denied and server-closed tasks, no cached fallback')
    def check_ledger():
        kit=root/'handoff'/'contract'
        rules=json.loads((kit/'review-plan.example.json').read_text(encoding='utf8'))
        rounds=json.loads((kit/'review-expected.example.json').read_text(encoding='utf8'))['rounds']
        assert rules['mode']=='example'
        initial=samples/'ledger'/'夏季现场核查.json'
        more=samples/'ledger'/'补送巡检明细.json'
        receipt=tid('service-receipt')
        run=btn('确认条件并核对')
        precheck=btn('预检条件')
        def execute(step):
            run.click()
            idle()
            expect(receipt).to_be_visible()
            wanted=rounds[step]
            expected=[str(wanted['visible_total'])]+['未知' if v is None else str(v) for v in wanted['month_values'].values()]
            assert receipt.locator('strong').all_inner_texts()==expected
            expect(receipt.locator('.rc-row')).to_have_count(wanted['expected_distinct_rows'])
            assert ('个复合键' in receipt.inner_text())==wanted['comparable']
            data=record(wanted['step'],expected)
            assert data['snapshot'] in receipt.inner_text()
            return data
        p.goto(base+'#config')
        btn('全部开通').click()
        p.goto(base+'#analysis/external')
        p.get_by_role('link',name='本地服务核对').click()
        btn('新建外部核对任务').click()
        idle()
        submit([initial],1)
        expect(p.get_by_label('统计主体')).to_have_value(rules['entity'])
        p.get_by_label('起始月份').fill(rules['months'][0])
        p.get_by_label('结束月份').fill(rules['months'][-1])
        for state in rules['filters'][1]['values']:
            p.get_by_role('checkbox',name=state,exact=True).check()
        spec=p.get_by_label('检查专业',exact=True)
        spec.fill('通风')
        expect(precheck).to_be_disabled()
        expect(p.locator('.rc')).to_contain_text('未匹配「通风」')
        expect(receipt).to_have_count(0)
        shot('05-no-match',True)
        btn('机械').click()
        precheck.click()
        idle()
        expect(tid('service-preview')).to_contain_text('2030-08')
        expect(tid('service-preview')).to_contain_text(initial.name)
        expect(receipt).to_have_count(0)
        shot('05-preview',True)
        expect(run).to_be_enabled()
        a=execute(0)
        receipt.locator('.rc-metrics button').nth(2).click()
        expect(receipt.locator('.rc-row')).to_have_count(0)
        expect(receipt.locator('.rc-summary')).to_contain_text(initial.name)
        receipt.locator('.rc-metrics button').nth(3).click()
        expect(receipt.locator('.rc-summary')).to_be_visible()
        shot('06-unknown',True)
        submit([more],2)
        b=execute(1)
        receipt.get_by_role('button',name=re.compile('查看本次多见的 5 个复合键')).click()
        expect(receipt.locator('.rc-row')).to_have_count(5)
        added=receipt.locator('.rc-row b').all_inner_texts()
        assert len(set(added))==5
        shot('07-compare',True)
        mobile('08-mobile-ledger')
        for i in range(5):
            if i:
                receipt.get_by_role('button',name=re.compile('查看本次多见')).click()
            row=receipt.locator('.rc-row').nth(i)
            expect(row).to_contain_text(more.name)
            row.get_by_role('button',name='查看原行').click()
            idle()
            expect(p.get_by_role('dialog')).to_contain_text(added[i].split(' / ')[-1])
            if not i:
                shot('09-row')
            btn('关闭来源').click()
        btn('撤回',file(more.name)).click()
        idle()
        expect(receipt).to_have_count(0)
        c=execute(2)
        assert a['task']==b['task']==c['task'] and len({r['snapshot'] for r in (a,b,c)})==3
        for name in [more.name,*[k.split(' / ')[-1] for k in added]]:
            expect(p.locator('body')).not_to_contain_text(name)
        shot('10-withdrawn',True)
        # Even a 200 carrying a previous snapshot must hide every result.
        def stale(route):
            reply=route.fetch()
            assert reply.ok
            payload=reply.json()
            payload['snapshot_id']=b['snapshot']
            route.fulfill(response=reply,json=payload)
        p.route(lab+'/tasks/*/execute',stale,times=1)
        run.click()
        expect(p.locator('.rc [role=alert]')).to_contain_text('不一致')
        expect(tid('service-counts')).to_have_count(0)
        expect(receipt).to_have_count(0)
        btn('恢复当前任务').click()
        idle()
        spec.fill('通风')
        expect(precheck).to_be_disabled()
        expect(receipt).to_have_count(0)
        # Verify the backend also rejects an unmatched structured request.
        btn('机械').click()
        p.get_by_role('checkbox',name='已销号').uncheck()
        def change(route):
            payload=route.request.post_data_json
            payload['filters'][0]['values']=['通风']
            route.continue_(post_data=json.dumps(payload,ensure_ascii=False))
        p.route(lab+'/tasks/*/plans',change,times=1)
        with p.expect_response(lambda r:r.url.endswith('/plans')) as response:
            precheck.click()
        assert response.value.status==422
        expect(p.locator('.rc [role=alert]')).to_be_visible()
        expect(receipt).to_have_count(0)
        btn('恢复当前任务').click()
        idle()
        p.get_by_label('结束月份').fill('2030-11')
        p.get_by_label('起始月份').fill('2030-11')
        precheck.click()
        idle()
        run.click()
        idle()
        assert receipt.locator('strong').all_inner_texts()==['未知','未知']
        expect(receipt.locator('.rc-row')).to_have_count(0)
        nav('资料盘点')
        btn('新建盘点任务').click()
        idle()
        submit([seven[1]],1)
        other=tid('task-id').inner_text()
        assert other!=a['task']
        nav('外部台账核对')
        expect(tid('task-id')).to_have_text(a['task'])
        expect(tid('snapshot-id')).to_have_text(c['snapshot'])
        expect(file(more.name)).to_have_count(0)
        # Force an old authorized read to arrive after switching tasks.
        p.evaluate("""() => {
          const send=window.fetch
          window.fetch=async (...args)=>{
            const r=await send(...args)
            if (r.url.includes('/files/')) {
              window.fetch=send
              await new Promise(resolve=>window.releaseRead=resolve)
            }
            return r
          }
        }""")
        btn('回看来源',file(initial.name)).click()
        p.wait_for_function('typeof window.releaseRead==="function"')
        nav('资料盘点')
        expect(tid('task-id')).to_have_text(other)
        p.evaluate('releaseRead()')
        p.wait_for_timeout(100)
        expect(p.get_by_role('dialog')).to_have_count(0)
        expect(p.locator('body')).not_to_contain_text(initial.name)
        close()
        p.go_back()
        expect(tid('task-id')).to_have_text(a['task'])
        expect(tid('snapshot-id')).to_have_text(c['snapshot'])
        expect(file(more.name)).to_have_count(0)
        p.route(lab+'/tasks/*/inventory',lambda r:r.abort(),times=1)
        btn('按授权刷新').click()
        expect(p.locator('.rc [role=alert]')).to_contain_text('未连接')
        expect(tid('service-counts')).to_have_count(0)
        expect(receipt).to_have_count(0)
        expect(p.locator('body')).not_to_contain_text(initial.name)
        shot('11-offline-error')
        btn('恢复当前任务').click()
        idle()
        close()
        p.route(lab+'/capabilities',lambda r:r.abort())
        p.reload()
        expect(p.locator('.rc [role=alert]')).to_contain_text('未连接')
        expect(p.locator('body')).not_to_contain_text('晋安精工')
        expect(p.locator('.sc-months')).to_have_count(0)
        expect(receipt).to_have_count(0)
        print('PASS exact filters, coverage, sources, 422, task separation, history, stale delivery and network failure')
    try:
        p=page()
        if 'ledger' not in sys.argv:
            check_inventory()
            denied_or_closed()
            p.close()
        if 'inventory' not in sys.argv:
            p=page()
            check_ledger()
        assert not errors,errors
        print('PASS browser checks, isolated loopback only')
    except Exception:
        shot('failure')
        print(responses[-10:])
        print(p.locator('body').inner_text()[:600], errors[:2])
        if btn('关闭任务').count():
            close()
        elif btn('恢复当前任务').count():
            btn('恢复当前任务').click()
            if btn('关闭任务').count():
                close()
        raise
    finally:
        browser.close()
