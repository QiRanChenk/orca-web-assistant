"""Run in disposable tests/labReply.py, real ingress callback path, real ledger, synthetic item."""
from loop import put_config
import json,sys
async def check(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click):
 L,ev=p.locator,p.evaluate;phone=tag=='手机'
 first=sys.argv[sys.argv.index('--cross-entry')+1]
 assert first in ('card','list','office')
 lost='--cross-lost'in sys.argv
 testBridge='--cross-bridge'in sys.argv
 if lost:put_config(home,'{"lose":true}')
 await p.emulate_media(reduced_motion='reduce',color_scheme='dark'if phone else'light')
 async def openOffice():
  await click(('#bar' if phone else '#rail')+' [data-cmd=office]')
  await wait('!!office?.instance&&!activeFetch')
  if testBridge:ok('空闲时允许处理',await ev('()=>!office.instance.handling()'))
  await click('#officeStage [data-act=tray]')
  await L('#officeStage .panel section .row').filter(has_text='事项 #901').first.click()
  await wait("!!inspection()?.record&&inspection().record.number===901&&modal?.type!=='desk-loading'")
  if testBridge:ok('办理时回调阻止离席',await ev('()=>office.instance.handling()'))
 async def leave():
  if await ev('()=>!!modal'):
   await L('#modal [data-cmd=close]').first.click()
   await wait('!modal')
  if await ev('()=>!!office'):
   if await L('#officeStage .panel [data-act=dismiss]').first.is_visible():await L('#officeStage .panel [data-act=dismiss]').first.click()
   await click('#officeStage [data-act=back]');await wait('!office&&!modal&&!activeFetch')
  if await ev("()=>screen!=='tasks'"):await click(('#bar'if phone else'#rail')+' [data-cmd=tasks]')
  await wait("screen==='tasks'&&!activeFetch&&!modal")
 async def visit(k,send=False):
  if k=='card':await row(901)
  if k=='list':
   await row(901,True);await wait("inspection()?.record?.number===901&&modal?.type==='details'")
   if send:await click('#modal [data-cmd=decide]')
  if k=='office':await openOffice()
  if k!='card':await wait("modal?.type==='decision'"if send else"modal?.type==='details'")
  await p.wait_for_timeout(120)
  ok(k+' 单一视图',await L('dialog[open]').count()<=(0 if k=='card' else 1))
 await visit(first,True)
 container='#decision ' if first=='card'else'#modal '
 button=L(container+'[data-cmd=sendReply]')
 ok('未答按钮禁用',await button.is_disabled())
 for i in range(2):await L(container+'fieldset').nth(i).locator('input').first.check()
 ok('差一题仍不可提交',await button.is_disabled()and not await records())
 await L(container+'[data-slot="2"]').fill('仅此一份合成标题')
 ok('全部有效且尚无预检',await button.is_enabled()and not set(wire)&{'prepare','deliverReply'})
 await ev("()=>labTrace.delay='prepare'")
 await button.dblclick(delay=25)
 await wait("!!labTrace.release")
 ok('双击合并为一次预检',await ev("()=>labTrace.prepares.length===1&&labTrace.sends.length===0"))
 await ev("()=>{labTrace.release();delete labTrace.release}")
 await wait("labTrace.sends.length===1&&!![...replyJobs.values()].find(j=>j.state==='"+('unknown'if lost else'accepted')+"')&&!activeFetch")
 await p.wait_for_timeout(300)
 if not lost:ok('成功立即回原视图',not await ev('()=>!!modal'))
 else:ok('回执未明只查询',await ev("()=>labTrace.sends.length===1"))
 await leave()
 visits=[]
 for k in ('list','office','card'):
  await visit(k)
  selector=('#decision ' if k=='card'else'#modal ')
  assert await ev("()=>((inspection()?.record||record)?.number===901)")
  blocked=not await L(selector+'[data-cmd=sendReply]:enabled').count()and not await L(selector+'[data-cmd=decide]:enabled').count()
  visits.append([k,blocked]);ok(k+' 同题没有可用的再次提交入口',blocked)
  if k=='card':await shot('已核对同题')
  await leave()
 await p.wait_for_timeout(250)
 calls=[i for i in map(json.loads,(home/'rpc.ndjson').read_text().splitlines()) if i['method']=='agent.send']
 got=await records();m=await ev("()=>({results:labTrace.results,reviews:labTrace.reviews,sent:labTrace.sends.length,prepared:labTrace.prepares.length,checked:labTrace.checks.length})")
 ok('仍只一次预检和提交，回执匹配原题',m['prepared']==m['sent']==len(calls)==len(got)==1 and not calls[0]['again']and calls[0]['matched']and calls[0]['number']==901 and '仅此一份合成标题'in got[0]['body'])
 ok('没有二次确认、结果框、外联或额外实发路径',not m['results']and not m['reviews']and not offsite and not errs and not set(wire)&{'send','redo','replay'})
 (out/(tag+'.json')).write_text(json.dumps(dict(tests=tests,entry=sys.argv[4],bridge=testBridge,viewport=p.viewport_size,received=len(got),metrics=m,first=first,lost=lost,checked=visits,offsite=offsite,errors=errs),ensure_ascii=False,indent=2))
 print(first,lost,len(tests),m,flush=True)
