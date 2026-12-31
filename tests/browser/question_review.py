"""通过合成收件端和真实网页核对两处入口。不载入真实附件。"""
from loop import revoke_on
import json,sys
async def check_review(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click):
 ev,L=p.evaluate,p.locator
 send='[data-cmd=sendReply]';prepare='[data-cmd=prepare]';before='--before' in sys.argv
 def cfg(**settings):
  (home/'settings.tmp').write_text(json.dumps(settings))
  (home/'settings.tmp').replace(home/'changed')
 async def tasks():
  if await ev("screen!=='tasks'"):await click(('#bar' if tag=='手机' else '#rail')+' [data-cmd=tasks]')
  await wait("screen==='tasks'&&!activeFetch&&!modal")
 async def enter(num,detail=False):
  await tasks();await row(num,detail)
  if detail or before:
   await click(('#modal' if detail else '#case-scroll')+' [data-cmd=decide]')
   await wait("modal?.type==='decision'&&replyItem()?.number==="+str(num))
  else:await wait("!!cardForm()&&record?.number==="+str(num))
 async def pick(note):
  await L('input[name=q0],input[name=case-q0]').first.check();await L('[data-slot="0"]').fill(note)
 async def ready(note):
  ok('本人点击前，原选项、文字和按钮可见 '+note,await unchanged(note) and await L(send).is_enabled()and await L(send).inner_text()in ('回复问题','确认发送'))
 async def changed_after_prepare(**settings):
  await ev("()=>labTrace.delay='prepare'")
  await click(send);await wait("!!labTrace.release")
  cfg(**settings);await ev("()=>{labTrace.release();delete labTrace.release}")
 async def close():
  while await ev('!!modal'):await click('#modal .modal-head [data-cmd=close]')
 async def unchanged(note):
  return await L('input[name=q0],input[name=case-q0]').first.is_checked() and await L('[data-slot="0"]').input_value()==note
 async def safe():
  return await ev("""()=>!labTrace.reviews&&!labTrace.results&&!labTrace.opens.includes('delivery')&&!$('replyResults')&&performance.getEntriesByType('navigation').length===1""")
 if '--review-office' in sys.argv:
  await p.emulate_media(reduced_motion='reduce')
  await click(('#bar' if tag=='手机' else '#rail')+' [data-cmd=office]')
  await click('#officeStage [data-act=tray]')
  for num in (179,906):
   target=L('#officeStage .panel section button.row').filter(has_text='事项 #'+str(num))
   await target.click()
   section=L('#modal')
   await section.locator('.preamble .prose').filter(has_text='核对与交付.md').first.wait_for()
   text=await section.inner_text()
   expected=['示例空间首版要一起加入新成员授权功能吗？','先沿用现有六位，有新成员时再加','一起加入逐个授权功能，新成员默认不勾选']if num==179 else['登录后权限提示是否正常？','正常，通过验收','仍需修改']
   ok('办公室原题、完整选项与随附文件名 '+str(num),all(x in text for x in expected+['核对与交付.md','确认发送']) and not any(x in text for x in ['Application','agent-session-attachments','长标识已隐藏','本机路径']))
   ok('办公室打开完整编辑器，未确认不写入 '+str(num),await section.locator('textarea').count() and await section.locator('[data-cmd=sendReply]').count()==1 and not await section.locator('[data-cmd=originHere],#reviewed').count()and not set(wire)&{'prepare','deliverReply','send','replay'} and not await records())
   await shot('合入-收件盘原题'+str(num))
   await close()
  await click('#officeStage .panel [data-act=dismiss]')
  await click('#officeStage [data-act=back]')
  await wait("!office&&screen==='tasks'&&!activeFetch&&!modal")
 await enter(179)
 ok('答复前事件对应单题两项，无默认选择',await L('input[name=q0],input[name=case-q0]').count()==2 and await L('input[name=q0]:checked').count()==0)
 await pick('保留合成补充')
 if before:
  ok('原版同构样本只可整理草稿',await ev("""()=>replyItem().replyReason.includes('未能完整核对原题和原会话')&&$('modal').textContent.includes('仅整理草稿')""") and await L(prepare).inner_text()=='预览草稿')
  await shot('修改前-179草稿')
  await click(prepare);await L('#replyWire').wait_for()
  ok('原版无发送凭证',not await L('#reviewed').count()and not await L(send).count() and not await records())
  await shot('修改前-仅可复制')
 else:
  ok('题面完整，附件只显示名称与核对指引，无路径碎片',await ev("""()=>{
   const v=replyItem(),s=JSON.stringify(v);
   return !v.replyReason&&!v.native&&!v.files.length&&!v.q.refs.length&&v.q.text.includes('核对与交付.md')&&v.q.text.includes('示例空间首版')&&
    v.q.text.includes('一起加入逐个授权功能，新成员默认不勾选')&&!/Application|agent-session-attachments|长标识已隐藏|本机路径|\\/private\\/tmp/.test(s)
  }"""))
  ok('无水平溢出',await ev("()=>[document.documentElement,$('decision'),$('decision').querySelector('.answer-scroll')].every(el=>el.scrollWidth<=el.clientWidth+1)"))
  await shot('修改后-179选择')
  cfg(channelFail=True)
  await click(send);await L('#decision .warning').wait_for()
  ok('核对会话失败原地重试，无发送',await unchanged('保留合成补充')and await L(send).inner_text()in ('回复问题','确认发送') and '原会话' in await L('#decision .warning').inner_text()and not await records())
  await shot('修改后-会话暂不可读')
  cfg(readFail=179);await click(send);await L('#decision .warning').filter(has_text='原题').wait_for()
  ok('原题短时不可读仍原处保留选择和输入',await unchanged('保留合成补充') and '原题' in await L('#decision .warning').inner_text() and not await records())
  cfg();await ready('保留合成补充')
  ok('仅保留原题和随附文件名，未开第二页',await ev("()=>cardForm().route.number===179&&$('decision').textContent.includes('核对与交付.md')&&!/Application|agent-session-attachments|长标识已隐藏|本机路径/.test($('decision').textContent)&&!labTrace.reviews"))
  await ev("()=>labTrace.delay='deliverReply'")
  if tag=='桌面':await L(send).dblclick(delay=25)
  else:await L(send).tap()
  await wait("!!labTrace.release")
  await L(send).evaluate("el=>el.click()")
  ok('延迟时原按钮立即忙，重复点击仅一次',await L(send).is_disabled() and await L(send).get_attribute('aria-busy')=='true'and wire.count('deliverReply')==1 and len(await records())==1)
  await ev("()=>{labTrace.release();delete labTrace.release}")
  await wait("!modal&&online&&!activeFetch&&record?.number===179&&thread.entries.some(e=>e.me&&e.text.includes('保留合成补充'))")
  sent=(await records())[0]['body']
  ok('原题版本与选项不变，不带路径和附件名','原题 e9136，版本 5' in sent and '先沿用现有六位，有新成员时再加'in sent and not any(x in sent for x in ('核对与交付.md','Application','agent-session-attachments')))
  ok('会话成功即收起，事项仍待处理',await safe()and await ev("()=>screen==='chat'&&record.pending&&!labTrace.notices.length&&thread.entries.filter(e=>e.me&&e.text.includes('保留合成补充')).length===1"))
  await shot('修改后-会话收起')
  cfg(finish=179);await ev("()=>{last=0;return watch()}");await wait("record?.working&&!record.pending")
  ok('原事项状态后续单独更新')
  await L('#input').fill('保留原会话编辑草稿')
  prepare='[data-cmd=retryReply]'
  cfg(missing=906);await enter(906,True);await pick('列表验收')
  ok('列表缺提问记录有只读重核',await L(prepare).inner_text()=='重新核对' and '没读全' in await L('.draft-reason').inner_text())
  await shot('修改后-原题待核对')
  n=wire.count('prepare');await click(prepare);await L('#modal .warning').wait_for()
  ok('未恢复时保留列表草稿，不生成预览',await unchanged('列表验收') and wire.count('prepare')==n)
  cfg();await click(prepare);await wait("""$('modal').querySelector('[data-cmd=sendReply]')?.textContent==='确认发送'""")
  ok('原题重读后仍需本人确认，未发消息',await unchanged('列表验收')and wire.count('prepare')==n and len(await records())==1)
  await ready('列表验收');await shot('修改后-列表验收')
  ok('跨助手的列表验收目标为列表原行',await ev("()=>modal.route.name==='文案助手'&&modal.route.bot!==botId&&modal.route.chat!==chatId"))
  await click(send);await wait("!modal&&!activeFetch&&screen==='tasks'")
  ok('列表发往第二个助手仅一次，原地收起无结果页',await safe()and len(await records())==2 and (await records())[1]['bot']=='文案助手')
  ok('列表核对与发送未覆盖原聊天草稿',await ev("()=>drafts.get(chatId)?.text==='保留原会话编辑草稿'"))
  await shot('修改后-列表收起')
  for number in (802,804):
   await enter(number,True)
   text=await L('#modal').inner_text()
   ok('路径遮住后可直接答复 '+str(number),('本机路径已隐藏' in text or '题目提到的文件' in text or await L('#modal .deliver').count()) and not await L('.draft-reason').count() and await L(send).count()==1 and not any(x in text for x in ['/Users/','agent-session-attachments','/private/tmp']))
   if number==802:await shot('修改后-选项含路径')
   await close()
  await enter(803,True)
  ok('原生授权另行引导，完全没有发送按钮','原生请求' in await L('#modalTitle').inner_text() and not await L(prepare).count()and not await L(send).count())
  await shot('修改后-原生请求');await close()
  await enter(805);await pick('无附件对照');await ready('无附件对照')
  await changed_after_prepare(channelFail=True);await L('#decision .warning').wait_for()
  ok('最终发送前暂时不可读，原处明确未发送，未误报原生权限',await L(send).is_enabled()and '原会话暂时不可读' in await L('#decision .warning').inner_text()and len(await records())==2)
  ok('最终重核中断仍可返回修改并保稿',await unchanged('无附件对照'))
  cfg();await ready('无附件对照');await close()
  await enter(807);await pick('断网后核对');await ready('断网后核对')
  await ev("()=>labTrace.lose='deliverReply'");await click(send)
  await wait("!online&&$('shell').hidden")
  ok('断线遮蔽，未知回执不重发',await ev("()=>!modal&&!$('feed').textContent&&[...replyJobs.values()].some(j=>j.state==='unknown'&&!j.text&&!j.confirmation)"))
  await ev("()=>window.dispatchEvent(new Event('online'))")
  await wait("online&&!activeFetch&&labTrace.checks.length&&!modal&&record?.number===807&&replyFor(record)?.state==='accepted'")
  ok('恢复后只读核对，原题仍待处理',len(await records())==3 and wire.count('deliverReply')==4 and await ev("()=>record.pending&&labTrace.checks.at(-1).id===labTrace.sends.at(-1).id"))
  await enter(909,True);await pick('原题已变请勿发送');await ready('原题已变请勿发送')
  await changed_after_prepare(changeQuestion=909)
  await L('#modal .warning').wait_for()
  ok('预检后换选项及版本，旧答复被拦截',await L(send).is_disabled()and '原事项或问题已更新' in await L('#modal .warning').inner_text()and len(await records())==3)
  await shot('修改后-原题变更拦截')
  cfg();await close()
  await enter(908,True);await pick('撤权即清除');await ready('撤权即清除')
  await revoke_on(p,home,'prepare');await click(send);await wait("!session&&!modal")
  ok('撤权清空且合成接收端无追加',len(await records())==3 and await ev("()=>!replyJobs.size&&!decisions.size&&!drafts.size&&!$('modal').textContent&&!$('feed').textContent&&$('shell').hidden"))
  rpc=[json.loads(x)for x in (home/'rpc.ndjson').read_text().splitlines()]
  sends=[x for x in rpc if x['method']=='agent.send']
  ok('仅三条不同原题，目标逐一匹配，未调用重发',len(sends)==3 and all(x['matched'] and not x['again']for x in sends)and [x['number'] for x in sends]==[179,906,807] and not set(wire).intersection({'send','replay','redo'}))
  ok('全过程无结果页，无自动提交',await safe()and await ev("()=>labTrace.sends.every(x=>x.human&&!('reviewed'in x)&&x.binding&&x.confirmation&&x.intent==='send-answer-v3')"))
 ok('无脚本错误或外联',not errs and not offsite)
 data=dict(tests=tests,engine='WebKit'if '--webkit'in sys.argv else 'Chrome',entry=sys.argv[4],viewport=p.viewport_size,offsite=offsite,errors=errs,
  metrics=await ev("()=>({reviews:labTrace.reviews,resultSignals:labTrace.results,checks:labTrace.checks.length,requests:labTrace.sends.length})"),
  sends=[] if before else sends,received=len(await records()))
 (out/(tag+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2))
 print(tag,len(tests),'passed',data['metrics'],flush=True)
