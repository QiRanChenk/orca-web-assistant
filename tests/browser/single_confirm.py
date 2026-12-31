"""Single explicit owner activation, synthetic stores only. No production session or matter."""
from loop import revoke_on
import json,sys

async def check_single(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click):
 assert '--office-reply' in sys.argv and str(home).startswith('/private/tmp/och126-test-') and (home/'LAB').is_file()
 ev,L=p.evaluate,p.locator
 send='#modal [data-cmd=sendReply]'
 text=L('#modal [data-slot="0"]')
 button=L(send)
 old='--before-single'in sys.argv
 def cfg(**values):
  (home/'labConfig.tmp').write_text(json.dumps(values))
  (home/'labConfig.tmp').replace(home/'changed')
 async def ready(num,note,detail=True):
  if await ev("screen!=='tasks'"):await click(('#bar' if tag=='手机' else '#rail')+' [data-cmd=tasks]')
  await wait("screen==='tasks'&&!activeFetch&&!modal")
  await row(num,detail)
  await click(('#modal'if detail else '#case-scroll')+' [data-cmd=decide]')
  await wait("modal?.type==='decision'&&replyItem().number==="+str(num))
  await L('input[name=q0]').first.check()
  await text.fill(note)
 async def close():
  while await ev('!!modal'):await click('#modal .modal-head [data-cmd=close]')
  await wait("!activeFetch&&online")
 async def hold():
  await ev("()=>labTrace.delay='prepare'")
  if tag=='手机':
   await button.tap()
   b=await button.bounding_box()
   await p.touchscreen.tap(b['x']+b['width']/2,b['y']+b['height']/2)
  else:await button.dblclick(delay=20)
  await wait('!!labTrace.release')
 async def release():
  await ev('()=>{labTrace.release();delete labTrace.release}')
 async def finish():
  rpc=[json.loads(x)for x in (home/'rpc.ndjson').read_text().splitlines()]if(home/'rpc.ndjson').exists()else[]
  calls=[x for x in rpc if x['method']=='agent.send']
  seen=await records()
  metrics=await ev("""()=>({panels:labTrace.opens,extraReview:labTrace.opens.filter(x=>x==='review').length,
   reviewDetected:labTrace.reviews>0,results:labTrace.results,preflight:labTrace.prepares.length,
   writeRequests:labTrace.sends.length,readChecks:labTrace.checks.length,notices:labTrace.notices})""")
  ok('无脚本错误、外联、重发或原生审批调用',not errs and not offsite and not set(wire)&{'send','replay','redo','approve'})
  ok('接收端严格按原题和原会话逐项一次',len(seen)==len(calls)and [c['number']for c in calls]==([]if old else [801,902])and all(c['matched'] and not c['again']for c in calls))
  if not old:
   ok('全过程零核对窗、零结果页、零额外通知',not any(metrics[k]for k in ('extraReview','reviewDetected','results','notices')))
   ok('每次写请求来自对应的本人操作、相同目标与版本，无预览或勾选声明',await ev("""()=>labTrace.sends.every(s=>
    s.intent==='send-answer-v3'&&s.human&&!!s.confirmation&&!!s.binding&&!('reviewed'in s)&&labTrace.prepares.filter(t=>
    t.human&&!('reviewed'in t)&&['bot','chat','item','epoch','stamp','binding','id','intent'].every(k=>s[k]===t[k])).length===1)&&
    new Set(labTrace.sends.map(s=>s.id)).size===labTrace.sends.length"""))
  data=dict(tests=tests,entry=sys.argv[4],engine='WebKit'if '--webkit'in sys.argv else 'Chrome',viewport=p.viewport_size,baseline=old,metrics=metrics,calls=calls,received=len(seen),errors=errs,offsite=offsite)
  (out/(tag+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2))
  print(tag,len(tests),'passed',metrics,len(seen),'received',flush=True)
 await p.emulate_media(reduced_motion='reduce')
 await row(801)
 await L('#input').fill('这段聊天草稿仍然保留')
 if old:await click('#case-scroll [data-cmd=decide]')
 else:
  button=L('#decision [data-cmd=sendReply]')
  text=L('#decision [data-slot="0"]')
 ok('打开不代选',not await L('input:checked').count())
 await L('input[name=q0]' if old else 'input[name=case-q0]').first.check()
 await text.fill('封面已通过，内页保持现有字号。')
 await text.press('Enter')
 await text.press('Backspace')
 await text.evaluate("""t=>{
  t.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
  t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:229,isComposing:true,bubbles:true}));
  t.dispatchEvent(new CompositionEvent('compositionend',{data:'字',bubbles:true}));
 }""")
 await text.blur()
 await p.wait_for_timeout(180)
 ok('点选、键入、回车和输入法确认不触发预检或投递',not set(wire)&{'prepare','deliverReply'}and not await records())
 await shot('01-答题')
 if old:
  await click('#modal [data-cmd=prepare]');await L('#reviewed').wait_for()
  await p.wait_for_timeout(150)
  ok('旧版需勾选和第二次操作，未投递',await button.is_disabled()and not await L('#reviewed').is_checked()and not await records())
  await shot('02-额外核对')
  return await finish()
 ok('单页只显示发送目标和确认发送',await button.inner_text()=='回复问题' and '设计助手'in await L('#decision header').inner_text()and not await L('#reviewed,[data-cmd=prepare],#replyWire').count())
 await button.evaluate("el=>el.click()")
 ok('脚本点击无效',not await ev("labTrace.prepares.length"))
 await hold()
 ok('弱网连按和预检中输入即时上锁',await button.is_disabled() and await text.is_disabled()and await button.get_attribute('aria-busy')=='true'and await ev("labTrace.prepares.length===1&&!labTrace.sends.length"))
 await shot('02-发送中')
 await release()
 await wait("!modal&&online&&!activeFetch&&thread.entries.some(e=>e.me&&e.text.includes('内页保持现有字号'))")
 ok('单击验收，自动收起、保稿、不跳转，送达仍待办',len(await records())==1 and await ev("()=>screen==='chat'&&record.number===801&&record.pending&&$('input').value==='这段聊天草稿仍然保留'&&labTrace.sends.length===1&&labTrace.prepares.length===1"))
 await shot('03-送达收起')
 button=L(send);text=L('#modal [data-slot="0"]')
 await ready(808,'中途关闭应取消')
 await hold();await close()
 await ready(902,'同意本次样册印刷')
 await release();await p.wait_for_timeout(200)
 ok('前一项预检晚到，不写入、不改投，不关闭新面板',await ev("()=>modal.route.number===902&&modal.route.name==='文案助手'&&labTrace.sends.length===1") and await text.input_value()=='同意本次样册印刷' and len(await records())==1)
 await click(send);await wait("!modal&&online&&!activeFetch&&screen==='tasks'")
 ok('跨助手列表精确送至原会话一次，保留聊天草稿',len(await records())==2 and (await records())[-1]['bot']=='文案助手'and await ev("()=>drafts.get(chatId)?.text==='这段聊天草稿仍然保留'&&labTrace.sends.length===2"))
 await ready(807,'题意有变请勿投递')
 await hold();cfg(changeQuestion=807);await release()
 await L('#modal .warning').wait_for()
 ok('预检后原题版本改变，服务拒绝投递，原地保稿',await button.is_disabled()and '未发送' in await L('#modal .warning').inner_text()and await text.input_value()=='题意有变请勿投递' and len(await records())==2)
 await shot('04-原题变更')
 cfg();await close()
 await ready(809,'目标变化不改投')
 cfg(labRename=True)
 await click(send);await L('#modal .warning').wait_for()
 ok('点击前原会话更名，预检阻断，未改投',await button.is_disabled() and '未发送' in await L('#modal .warning').inner_text() and await text.input_value()=='目标变化不改投' and len(await records())==2 and await ev("labTrace.sends.length===3"))
 cfg();await close()
 await ready(810,'发送前必须一致')
 await hold()
 await text.evaluate("t=>t.value='已经修改的内容'")
 await release();await L('#modal .warning').wait_for()
 ok('预检期间表单变化不继续，保留最新内容',await button.is_enabled()and '内容已变化' in await L('#modal .warning').inner_text()and await text.input_value()=='已经修改的内容' and await ev("labTrace.sends.length===3"))
 await close()
 await ready(812,'页面隐藏不自动投递')
 await hold()
 await ev("""()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));}""")
 await release();await wait("!modal?.preparing")
 ok('预检期间转到后台，当前操作中断',await ev("labTrace.sends.length===3")and len(await records())==2)
 await ev("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}""")
 await wait("online&&!activeFetch&&!parked&&modal?.type==='decision'&&screen==='tasks'")
 ok('短切中断预检，仍是同一原题且不自动发送',await text.input_value()=='页面隐藏不自动投递' and await ev("labTrace.sends.length===3"))
 await close()
 await row(812,True);await click('#modal [data-cmd=decide]')
 ok('返回后手动再次打开，仍保留草稿，未重发',await text.input_value()=='页面隐藏不自动投递'and await button.is_enabled() and await ev("labTrace.sends.length===3"))
 await close()
 await ready(811,'撤权时清除')
 await revoke_on(p,home,'prepare');await click(send);await wait('!session&&!modal')
 ok('预检前撤权清除表单和所有草稿，未追加投递',await ev("()=>!drafts.size&&!decisions.size&&!replyJobs.size&&$('shell').hidden&&labTrace.sends.length===3"))
 await finish()
