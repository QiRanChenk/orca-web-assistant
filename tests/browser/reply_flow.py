"""Synthetic owner replies. Real UI, HTTP, session, ledger and receiver adapter, no live user."""
import json, sys

async def check_reply(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out):
 ev,L=p.evaluate,p.locator
 async def wait(cond):
  await p.wait_for_function('()=>'+cond)
 async def click(sel):
  await L(sel).click()
 async def row(number,detail=False):
  node=L('.taskrow').filter(has_text='事项 #'+str(number))
  if detail:node=node.locator('..').locator('[data-cmd=inspect]')
  await node.click()
  if not detail:await wait("screen==='chat'&&record?.number==="+str(number)+"&&!activeFetch")
 async def review(number,detail=False,note='版心保持居中',choice=0,back=False):
  await row(number,detail)
  if detail or '--before'in sys.argv:await click(('#modal' if detail else '#case-scroll')+' [data-cmd=decide]')
  await L('input[name=q0],input[name=case-q0]').nth(choice).check()
  await L('[data-slot="0"]').fill(note)
  if '--before' in sys.argv:  # historical 177 comparison only
   await click('[data-cmd=prepare]');await L('#reviewed').check()
   return
  ok('单页明确发送对象 #'+str(number),await ev("n=>{const m=modal||cardForm();return m.route.number===n&&!!m.route.binding&&m.root.textContent.includes(m.route.name)}",number) and await L('[data-cmd=sendReply]').inner_text()==('确认发送' if detail else '回复问题'))
  if back:
   ok('选择和补充保留，未自动预检',await L('input[name=q0],input[name=case-q0]').nth(choice).is_checked() and await L('[data-slot="0"]').input_value()==note and not await ev('labTrace.prepares.length'))
 await ev("""()=>{
  window.labTrace={results:0,reviews:0,prepares:[],notices:[],checks:[],sends:[],opens:[]};
  const t=window.labTrace,d=$('modal');
  const old=openModal;
  openModal=function(type,title,...args){t.opens.push(type);if(type==='review')t.reviews++;if(type==='delivery'||title.includes('核对结果'))t.results++;return old(type,title,...args)};
  const original=notify;notify=function(text){t.notices.push(text);return original(text)};
  new MutationObserver(rows=>{for(const r of rows){
   if(r.oldValue==='modal-review'||d.querySelector('.modal-review,#reviewed,#replyWire'))t.reviews++;
   for(const n of r.addedNodes)if(n.id==='reviewed'||n.id==='replyWire'||n.querySelector?.('#reviewed,#replyWire'))t.reviews++;
   if(r.oldValue==='modal-delivery'||d.classList.contains('modal-delivery'))t.results++;
   for(const n of r.addedNodes)if(n.id==='replyResults'||n.querySelector?.('#replyResults')||n.textContent.includes('核对结果 ·'))t.results++;
  }}).observe(d,{attributes:true,attributeFilter:['class'],attributeOldValue:true,subtree:true,childList:true});
  const request=window.fetch;
  window.fetch=async function(url,opts){
   if(url!=='/api')return request(url,opts);
   const a=JSON.parse(opts.body),action=a.action;
   if(action==='prepare')t.prepares.push(a);
   if(action==='checkAnswer')t.checks.push(a);
   if(action==='deliverReply')t.sends.push(a);
   const r=await request(url,opts);
   if(t.delay===action){delete t.delay;await new Promise(resolve=>t.release=resolve)}
   if(t.lose===action){delete t.lose;throw Error('lost response')}
   return r;
  };
 }""")
 if '--cross-entry'in sys.argv:
  from cross_entry import check
  return await check(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click)
 if '--card-reload' in sys.argv:
  from card_reload import check
  return await check(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click)
 if '--card' in sys.argv:
  from card_reply import check_card
  return await check_card(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click)
 if '--single-confirm' in sys.argv:
  from single_confirm import check_single
  return await check_single(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click)
 if '--office-reply' in sys.argv:
  from office_reply import check_office_reply
  return await check_office_reply(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click)
 if '--review' in sys.argv:
  from question_review import check_review
  return await check_review(p,home,tag,tests,shot,wire,ok,records,errs,offsite,out,row,wait,click)
 if '--before' in sys.argv:
  await review(801,back=True)
  await shot('修改前-核对');await click('[data-cmd=sendReply]');await L('#replyResults').wait_for()
  await shot('修改前-结果页')
  ok('基线送达后出现结果页',await ev("labTrace.results>0&&modal.type==='delivery'") and len(await records())==1)
 else:
  send='[data-cmd=sendReply]'
  def cfg(**settings):
   dest=home/'changed'
   (home/'settings.tmp').write_text(json.dumps(settings))
   (home/'settings.tmp').replace(dest)
  async def tasks():
   if await ev("screen!=='tasks'"):await click(('#bar' if tag=='手机' else '#rail')+' [data-cmd=tasks]')
   await wait("screen==='tasks'&&!activeFetch&&!modal")
  async def submitted():
   await wait("!modal&&online&&!activeFetch&&!cardForm()?.preparing&&!cardForm()?.sending")
  async def snapshot():
   return await ev("""()=>[screen,tab,botId,chatId,itemId,$('feed').scrollTop,$('case-scroll')?.scrollTop||0,document.activeElement.id||navKey(document.activeElement),pending()]""")
  async def hold():
   await ev("()=>labTrace.delay='deliverReply'")
   if tag=='手机':await L(send).tap()
   else:await L(send).dblclick(delay=30)
   await wait("!!labTrace.release")
   ok('原按钮立即忙态并阻止连点',await ev("""()=>(modal||cardForm()).root.querySelector('[data-slot]').disabled&&[...(modal||cardForm()).root.querySelectorAll('[data-cmd=sendReply]')].some(b=>b.disabled&&b.getAttribute('aria-busy')==='true'&&b.textContent.includes('发送中'))"""))
   await L(send).evaluate("el=>el.click()")
  async def release():
   await ev("()=>{labTrace.release();delete labTrace.release}")
  async def safe():
   ok('全过程没有结果弹窗、成功通知和重载',await ev("()=>!labTrace.reviews&&labTrace.results===0&&!labTrace.notices.length&&!labTrace.opens.includes('delivery')&&!$('replyResults')&&$('toast').hidden&&performance.getEntriesByType('navigation').length===1"))
  await review(801,back=True)
  await p.wait_for_timeout(180)
  await shot('修改后-答题')
  await hold();await shot('修改后-忙态')
  ok('核对阶段原页面与收件记录',await ev("screen==='chat'&&record.number===801&&labTrace.sends.length===1&&pending()===30") and len(await records())==1)
  await release();await submitted()
  await wait("thread.entries.some(e=>e.me&&e.text.includes('版心保持居中'))")
  ok('消息自动出现一次，原题仍待处理，未出现回读或再次提交按钮',await ev("""()=>record.pending&&pending()===30&&thread.entries.filter(e=>e.me&&e.text.includes('版心保持居中')).length===1&&!$('decision').querySelector('[data-cmd=decide],[data-cmd=retry]')&&!$('decision').textContent.includes('已收到消息')"""))
  await safe();await shot('修改后-会话')
  cfg(finish=801)
  if '--realtime' in sys.argv:
   await wait("record.working&&pending()===29")
  else:await ev("()=>watch()")
  ok('原事项转为进行中才更新数量',await ev("record.working&&!record.pending&&pending()===29"))
  await shot('修改后-事项更新')
  await L('#input').fill('留在设计会话的草稿')
  await tasks();cfg(queue=True)
  await ev("""()=>{const n=[...document.querySelectorAll('.taskrow')].find(r=>r.textContent.includes('#909'));n.scrollIntoView({block:'center'})}""")
  before=await snapshot()
  await review(909,detail=True,note='仅反馈第九版')
  ok('跨助手列表使用该行目标',await ev("modal.route.bot!==botId&&modal.route.chat!==chatId&&modal.route.name==='文案助手'"))
  await shot('修改后-列表答题')
  await click(send);await submitted()
  after=await snapshot()
  positions={'listBefore':before[5],'listAfter':after[5],'listFocus':after[7].split('/')[0]}
  ok('已排队即收起，保留列表位置、焦点、页签、助手及草稿',before[:5]==after[:5] and before[5]>0 and abs(before[5]-after[5])<2 and after[7].startswith('inspect/') and after[8]==29 and await ev("drafts.get(chatId)?.text==='留在设计会话的草稿'"))
  ok('列表项发送到对应助手一次',len(await records())==2 and (await records())[-1]['bot']=='文案助手' and '仅反馈第九版' in (await records())[-1]['body'])
  await safe();await shot('修改后-原列表')
  cfg(finish=909)
  if '--realtime' in sys.argv:
   await p.wait_for_function("()=>pending()===28",timeout=23000)
  else:await ev("()=>{last=0;return watch()}")
  ok('列表按原事项自动变化，消失行的焦点有落点',await ev("screen==='tasks'&&pending()===28&&document.activeElement.dataset.cmd==='tab'") and not await L('.taskrow').filter(has_text='事项 #909').count())
  await click('#bar [data-cmd=back]');await wait("thread&&!activeFetch&&screen==='chat'")
  ok('回到原编辑器草稿仍在',await L('#input').input_value()=='留在设计会话的草稿')
  await tasks();cfg()
  await row(802)
  await L('#input').fill('给下一条消息的草稿')
  await ev("()=>{$('input').focus();$('input').setSelectionRange(2,4)}")
  ok('业务意见不默认批准',not await L('input[name=case-q0]:checked').count())
  await L('input[name=case-q0]').nth(1).check()
  await ev("()=>{$('input').focus({preventScroll:true});$('input').setSelectionRange(2,4)}")
  old=await snapshot()
  await click(send);await submitted();await p.wait_for_timeout(350)
  fresh=await snapshot()
  positions.update(chatBefore=old[5],chatAfter=fresh[5],chatFocus=fresh[7],selection=await ev("()=>[$('input').selectionStart,$('input').selectionEnd]"))
  ok('保留聊天底部、输入草稿、焦点及选区',old[:5]==fresh[:5] and old[5]>0 and abs(fresh[5]-await ev("()=>$('feed').scrollHeight-$('feed').clientHeight"))<2 and await ev("()=>document.activeElement===$('input')&&$('input').value==='给下一条消息的草稿'&&$('input').selectionStart===2&&$('input').selectionEnd===4"))
  ok('明确拒绝意见只到原会话一次',len(await records())==3 and '拒绝' in (await records())[-1]['body'])
  await safe()

  # A successful, delayed receipt cannot close a later review from the other entry.
  await tasks();await review(803,True,note='原事项延迟收件')
  await hold();await click('#modal .modal-head [data-cmd=close]');await submitted()
  await review(902,note='新表单不受影响')
  await ev('()=>labTrace.current=cardForm()')
  await release();await p.wait_for_timeout(150)
  ok('晚到回执不误关新表单，不改目标、正文和选择',await ev("()=>!modal&&cardForm()===labTrace.current&&record.number===902")and await L('[data-slot="0"]').input_value()=='新表单不受影响'and await L('input[name=case-q0]').first.is_checked())
  ok('批准意见须主动选择和确认','回复问题' in await L(send).inner_text())
  await click(send);await submitted()
  ok('两个独立原题各一条，异助手不串发',len(await records())==5 and (await records())[-1]['bot']=='文案助手' and '批准' in (await records())[-1]['body'])
  await safe()
  # A new native authorization before dispatch is a definite failure. Nothing can resend it.
  await tasks();await review(804,True,note='保留修改说明')
  await ev("()=>labTrace.delay='prepare'")
  await click(send);await wait('!!labTrace.release')
  cfg(pending=True)
  await release();await L('#modal .warning').wait_for()
  ok('明确失败留在答题页，未送信',len(await records())==5 and await L(send).is_disabled() and '未发送' in await L('#modal .warning').inner_text())
  await shot('修改后-失败')
  ok('失败后原文字和选择保留',await L('[data-slot="0"]').input_value()=='保留修改说明' and await L('input[name=q0]').first.is_checked())
  cfg()
  await L(send).evaluate('el=>el.click()')
  ok('失败后不自动补发',await L(send).is_disabled() and len(await records())==5)
  for _ in range(2):await click('#modal .modal-head [data-cmd=close]')
  await tasks()
  cfg(refuse=True)
  await review(805,note='接收端拒收示例')
  await click(send);await L('#decision .warning').wait_for()
  ok('明确拒收原处说明，防重记录生效','拒收' in await L('#decision .warning').inner_text() and await L(send).is_disabled() and len(await records())==5)
  ok('拒收保留输入且无重发入口',await L('[data-slot="0"]').input_value()=='接收端拒收示例' and not await L('[data-cmd=prepare]').count())
  await safe()
  # Drop only the response, after the real isolated service has persisted its receipt.
  cfg();await tasks();await review(806,note='断线后只读')
  await ev("()=>{labTrace.delay='deliverReply';labTrace.lose='deliverReply'}")
  await click(send);await wait('!!labTrace.release')
  await ev("()=>{$('feed').scrollTop=207}")
  await release()
  await wait("!online&&$('shell').hidden")
  ok('失联遮蔽内容，操作只保留核实所需编号',await ev("()=>!modal&&!$('feed').textContent&&!$('modal').textContent&&[...replyJobs.values()].some(j=>j.state==='unknown'&&!j.text&&!j.confirmation)"))
  await shot('修改后-断线')
  await ev("()=>window.dispatchEvent(new Event('online'))")
  await wait("online&&!activeFetch&&labTrace.checks.length>=1&&!modal&&record?.number===806&&replyFor(record)?.state==='accepted'")
  positions.update(disconnectBefore=207,disconnectAfter=await ev("()=> $('feed').scrollTop"))
  ok('重新授权后保留断线前阅读位置',await ev("()=>Math.abs($('feed').scrollTop-207)<2"))
  ok('重连自动按原操作只读，消息一次，原题仍待处理',len(await records())==6 and await ev("()=>record.pending&&labTrace.checks.at(-1).id===labTrace.sends.at(-1).id&&thread.entries.filter(e=>e.me&&e.text.includes('断线后只读')).length===1"))
  await safe()
  # Here the browser receives an explicit unknown. Suppress the late check response, then switch.
  cfg(lose=True);await tasks();await review(807,True,note='原回执未知')
  await ev("()=>labTrace.delay='checkAnswer'")
  await click(send);await wait("!!labTrace.release")
  ok('不确定留原表单只读提示，不允许直接重发',await L(send).is_disabled() and '核实' in await L('#modal .warning').inner_text() and len(await records())==7)
  await shot('修改后-回执不明')
  await click('#modal .modal-head [data-cmd=close]');await submitted()
  ok('自行关闭后列表仍标记送达不明','核实' in await L('.taskrow').filter(has_text='事项 #807').inner_text())
  await review(910,True,note='切换列表题目')
  await release();await p.wait_for_timeout(160)
  ok('晚到的只读核对不重开、不误关',await ev("()=>modal.type==='decision'&&modal.route.number===910&&$('modal').querySelector('[data-slot]').value==='切换列表题目'"))
  for _ in range(2):await click('#modal .modal-head [data-cmd=close]')
  await tasks();await row(807)
  ok('返回原会话显示不确定提示且无二次答复入口',not await L('#case-scroll [data-cmd=decide]').count() and '核实' in await L('#decision').inner_text())
  await safe()
  slow='--realtime' in sys.argv
  if slow:
   cfg();await tasks();await review(810,True,note='慢响应先读到回执')
   await hold()
   await p.wait_for_function("()=>!modal&&online&&!activeFetch&&labTrace.checks.some(c=>c.id===labTrace.sends.at(-1).id)",timeout=16000)
   ok('慢提交未返回，自动只读已核实就收起',await ev("()=>!!labTrace.release&&screen==='tasks'")and len(await records())==8)
   await review(911,True,note='旧响应不能关闭我')
   await release();await p.wait_for_timeout(180)
   ok('只读已成功，迟到写回执不干扰新表单',await ev("()=>modal.type==='decision'&&modal.route.number===911"))
   for _ in range(2):await click('#modal .modal-head [data-cmd=close]')
   await safe()
  # Server rejects a revoked synthetic login. No native call or old-page data can survive it.
  cfg();await tasks();await review(808,True,note='撤权时必须清除')
  await ev("()=>labTrace.delay='prepare'")
  await click(send);await wait('!!labTrace.release');cfg(revoked=True)
  await release();await wait("!session&&!modal")
  ok('撤权清除所有核实项、正文和草稿，不调用原会话',len(await records())==7+slow and await ev("()=>!replyJobs.size&&!decisions.size&&!drafts.size&&!$('modal').textContent&&!$('feed').textContent&&$('shell').hidden"))
  await shot('修改后-撤权')
  await safe()
  rpc=[json.loads(x)for x in (home/'rpc.ndjson').read_text().splitlines()]
  sends=[x for x in rpc if x['method']=='agent.send']
  ok('原会话只收到逐条匹配的操作，拒收一次，其余均无重复',len(sends)==8+slow and all(x['matched'] and not x['again']for x in sends)and len(set(x['number'] for x in sends))==8+slow and len(await records())==7+slow)
  ok('只读核对不含正文或授权令牌，不调用普通聊天重发',not set(wire).intersection({'send','replay','redo'})and await ev("()=>labTrace.checks.length>=2&&labTrace.checks.every(c=>!c.text&&!c.confirmation&&labTrace.sends.some(s=>['bot','chat','item','stamp','epoch','id'].every(k=>c[k]===s[k])))"))
  ok('每次写操作都有完整本人确认参数',wire.count('deliverReply')==10+slow and await ev("()=>labTrace.sends.every(x=>x.human&&!('reviewed'in x)&&x.binding&&x.confirmation&&x.intent==='send-answer-v3')"))
  (out/(tag+'-合成接收端.json')).write_text(json.dumps(sends,ensure_ascii=False,indent=2))

 ok('无脚本错误或外联',not errs and not offsite)
 data=dict(tests=tests,realtime='--realtime' in sys.argv,positions=None if '--before' in sys.argv else positions,engine='WebKit'if '--webkit'in sys.argv else 'Chrome',entry=sys.argv[4],viewport=p.viewport_size,offsite=offsite,errors=errs,
           metrics=await ev("()=>({opens:labTrace.opens,resultDialogs:labTrace.opens.filter(x=>x==='delivery').length,resultSignals:labTrace.results,reviews:labTrace.reviews,prepares:labTrace.prepares.length,notices:labTrace.notices,checks:labTrace.checks.length,sends:labTrace.sends.length})"),received=len(await records()))
 (out/(tag+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2))
 print(tag,len(tests),'passed',{k:v for k,v in data['metrics'].items() if k!='opens'},flush=True)
