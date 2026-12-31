"""Use only the temporary browser rig, no desktop session or real login."""
from loop import put_config
import hashlib,json,sys
async def check_sequence(p,home,tag,tests,shot,wire,ok,records,add,scenario,errs,offsite,OUT):
 old='--old'in sys.argv
 L=p.locator
 ev=p.evaluate
 def cfg(**fields):put_config(home,json.dumps(fields))
 def calls(method=None):
  f=home/'rpc.ndjson'
  rows=[json.loads(s)for s in f.read_text().splitlines()]if f.exists()else []
  return [r for r in rows if not method or r['method']==method]
 def created():return calls('bots.session.start')
 def delivered():return calls('agent.send')
 async def until(js):await p.wait_for_function('()=>'+js)
 async def ready():
  await until("online&&session&&!post&&!activeFetch&&!!$('input')")
 async def modal():
  await until("online&&session&&!post&&!!modal")
 async def dismiss():
  await L('#modal .modal-head [data-cmd=close]').click()
  await ready()
 async def choose(agent,model=None,effort=None):
  await until("screen==='new'&&!!tuned()?.models.length&&!tuned().loading")
  await L('#tuneBtn').click()
  await L('[data-cmd=setProvider][data-id='+agent+']').click()
  await until("!tuned().loading&&tuned().agent==='"+agent+"'")
  await L('[data-cmd=setModel][data-id="'+(model or ('gpt-6.3-astra'if agent=='codex'else 'claude-opus-5-6'))+'"]').click()
  await L('[data-cmd=setEffort][data-id="'+(effort or ('high'if agent=='codex'else'medium'))+'"]').click()
  await L('#input').press('Escape')
 async def prepare(agent='codex',text='合成样本甲',**setting):
  cfg(**setting)
  await ev("()=>startDraft(bots.find(b=>b.name==='协调助手'))")
  await choose(agent)
  await L('#input').fill(text)
 async def send():
  await L('#send').click()
  await ready()
 async def accepted(agent,model,effort):
  await until("screen==='chat'&&!!thread&&thread.entries.some(e=>e.text==='合成应答')")
  first=delivered()[-1];new=created()[-1]
  assert first['sessionId']==new['sessionId'] and first['target']==new['target']=='协调助手'
  assert first['provider']==new['provider']==agent and first['settings']==dict(model=model,effort=effort)
  assert first['originalUnchanged'] and new['explicit']
  assert await ev("()=>bot().chats.filter(c=>c.key===chatId).length===1&&[...document.querySelectorAll('[data-cmd=history]')].filter(x=>x.dataset.id===chatId).length===1")
  assert len(await records())==len(delivered()) and not await L('#input').input_value()
 async def store():
  ok('无外联及页面脚本错误',not offsite and not errs)
  evidence=dict(old=old,tests=tests,starts=len(created()),sends=len(delivered()),received=len(await records()),calls=[{k:v for k,v in r.items()if k!='sessionId'} for r in calls()])
  (OUT/(tag+'.json')).write_text(json.dumps(evidence,ensure_ascii=False,indent=1))
  print(tag,len(tests),'passed',flush=True)
 await prepare()
 await send()
 await accepted('codex','gpt-6.3-astra','high')
 ok('第一次真正新建 Codex 高，首条和合成应答同目标，侧栏唯一',len(delivered())==1 and not created()[0]['yesterday'])
 await prepare('claude','合成样本乙',yesterday=True)
 prior=await ev("()=>bot().chats.find(c=>c.title==='昨天的空对话').key")
 before=await ev("()=>bot().chats.length")
 await send()
 if old:
  await modal()
  ok('原版第一次拦截原生复用',len(created())==2 and len(delivered())==1 and '复用' in await L('#modal').inner_text())
  await dismiss();await send();await modal()
  ok('再次点击复现截图中的未确认错误且未发送',len(created())==2 and len(delivered())==1 and '无法确认此前创建结果' in await L('#modal').inner_text()and await L('#input').input_value()=='合成样本乙')
  await shot('旧版复现');return await store()
 await accepted('claude','claude-opus-5-6','medium')
 ok('一次点击复用昨天 Claude 中，实际返回目标相同，未添加侧栏副本',len(created())==len(delivered())==2 and created()[1]['yesterday']and await ev("()=>chatId") == prior and await ev("()=>bot().chats.length")==before)
 ok('没有改动复用目标模型和强度',not [x for x in calls('agentSession.setOption')if x['sessionId']==created()[1]['sessionId']])
 inbox=await records()
 first_target,second_target=[c['sessionId']for c in created()]
 expected=[(first_target,'合成样本甲'),(second_target,'合成样本乙')]
 assert first_target!=second_target and len(inbox)==2 and not await ev('()=>!!modal')
 assert [(r['destination'],r['hash'])for r in inbox]==[(sid,hashlib.sha256(body.encode()).hexdigest())for sid,body in expected]
 assert await ev("()=>['同配置甲','同配置乙','昨天的空对话'].every(title=>bot().chats.filter(c=>c.title===title).length===1)")
 assert await ev("()=>thread.entries.filter(x=>x.me&&x.text==='合成样本乙').length===1&&!thread.entries.some(x=>x.text==='合成样本甲')")
 ok('一次首发只投原生返回的空会话，Codex 和同配置候选均未误收',True)
 await shot('复用成功')
 await prepare('codex','合成样本乙');await send();await accepted('codex','gpt-6.3-astra','high')
 ok('反向切换和相同正文分别新建一次',len(set(x['sessionId']for x in delivered()))==3)
 await prepare('claude','合成样本乙');await send();await accepted('claude','claude-opus-5-6','medium')
 ok('同供应商相同正文另起意图，不复用上次成功的发送记录',len(set(x['sessionId']for x in delivered()))==4)
 await prepare('claude','合成保留',yesterday=True)
 await add('选择',[('合成资料.abc','',b'labSYNTHETIC')])
 await send();await modal()
 ok('原生返回已开始的旧会话时停止，正文和附件留在新建页',len(delivered())==4 and await L('#input').input_value()=='合成保留'+('[文件1.abc]' if tag=='手机' else '') and await L('.chip').count()==1)
 await L('[data-cmd=inspectNew]').click();await L('[data-cmd=resetNew]').wait_for()
 await L('[data-cmd=resetNew]').click();await ready()
 ok('用户主动核对后解除本页关联，无隐式重发或清稿',len(delivered())==4 and len(created())==5 and await L('.chip').count()==1)
 cfg(createError='permission_denied');await send();await modal()
 ok('原生明确拒绝创建显示失败',len(created())==6 and '拒绝' in await L('#modal').inner_text())
 await L('[data-cmd=inspectNew]').click();await L('[data-cmd=resetNew]').click();await ready()
 cfg(createLost=True);await send();await modal()
 ok('原生超时，保留草稿和创建防重',len(created())==7 and len(delivered())==4 and '未取得' in await L('#modal').inner_text())
 await dismiss();await send();await modal()
 ok('重复点仅只读核对，不再创建或发送',len(created())==7 and len(delivered())==4 and await L('.chip').count()==1)
 await shot('未确认核对')
 await L('[data-cmd=resetNew]').click();await ready()
 cfg();await send();await accepted('claude','claude-opus-5-6','medium')
 ok('核对后由人重新提交一次，保留原附件字节',len(delivered())==5 and (await records())[-1]['refs'][0]['sha256']==hashlib.sha256(b'labSYNTHETIC').hexdigest())
 await prepare('codex','合成不明',lose=True)
 await send()
 ok('首条已收但回执丢失，原稿保留',len(delivered())==6 and await L('#input').input_value()=='合成不明' and await ev("()=>screen==='new'"))
 await send();await modal()
 ok('首条收件不明时再次点发送只读检查',len(delivered())==6 and len(created())==9)
 await dismiss()
 raw=await ev("()=>JSON.stringify(sessionStorage)")
 ok('浏览器仅保留不透明编号',not any(t in raw for t in ['合成不明','gpt-6.3-astra','合成资料.abc']))
 await p.reload();await modal()
 ok('刷新后回到核对，不自动创建或发送',len(created())==9 and len(delivered())==6 and await L('[data-cmd=seeNew]').count()==1)
 await L('[data-cmd=seeNew]').click();await until("screen==='chat'&&thread?.entries.length>0")
 ok('从回执只读跳转实际会话',len(delivered())==6 and await ev("()=>thread.entries.some(x=>x.text==='合成不明')"))
 await ev("()=>startDraft(bot())")
 await until("!tuned().loading");await L('#input').fill('合成临时');await send();await modal()
 await L('[data-cmd=resetNew]').click();await ready()
 await prepare('claude','旧版合成保留')
 await add('选择',[('旧稿.bin','',b'old-files')])
 oldop=(home/'legacy-id').read_text()
 await ev('op=>{draft().createId=op}',oldop)
 await send();await modal()
 ok('原版遗留未知占位不能自动重建或补发',len(created())==9 and len(delivered())==6 and await L('.chip').count()==1)
 await L('[data-cmd=inspectNew]').click();await L('[data-cmd=resetNew]').wait_for()
 await L('[data-cmd=resetNew]').click();await ready()
 ok('核对旧记录只解除关联，两次点击间没有新建或发送',len(created())==9 and len(delivered())==6 and await L('#input').input_value()=='旧版合成保留'+('[文件1.bin]' if tag=='手机' else '') and await L('.chip').count()==1)
 await send();await accepted('claude','claude-opus-5-6','medium')
 ok('再次亲自发送一次，旧草稿原附件一致',len(created())==10 and len(delivered())==7 and (await records())[-1]['refs'][0]['sha256']==hashlib.sha256(b'old-files').hexdigest())
 await store()
