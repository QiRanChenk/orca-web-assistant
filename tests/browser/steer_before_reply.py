"""Additional test for a steering attempt before any answer. Only synthetic runtime and new profiles."""
from loop import put_config
import sys,runpy,asyncio,json,os,hashlib
from pathlib import Path
suite=Path(__file__).resolve().parent
sys.path.insert(0,str(suite))
import send_recovery as spec
async def before(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,out):
 assert str(home).startswith('/private/tmp/och126-test-') and (home/'LAB').is_file()
 ev=p.evaluate;L=p.locator;phone=tag=='手机'
 def cfg(**kw):put_config(home,json.dumps(dict(steerTest=True,handover=True,wait=True,**kw)))
 def calls():
  f=home/'rpc.ndjson'
  return [json.loads(x)for x in f.read_text().splitlines()if json.loads(x)['method']=='agent.send']if f.exists()else[]
 async def until(s):await p.wait_for_function('()=>'+s)
 async def idle():await until("session&&online&&!post&&!activeFetch&&screen==='chat'&&!!thread&&!!$('input')")
 async def tick():await idle();await ev('()=>sync(false,false)');await idle()
 async def text(s):await L('#input').fill(s);await L('#input').focus()
 async def tap(sel='#send'):
  if phone:await L(sel).tap()
  else:await L(sel).click()
 async def submit(s):await text(s);await tap();await idle()
 retry='[data-cmd=retrySend]'
 cfg(fence=1,turn=1,working=False,reproduce=True)
 await ev("()=>{const b=bots.find(b=>b.name==='文案助手');navigate(b,b.chats.find(c=>c.home).key)}");await idle()
 await submit('合成首条 · 尚未回复')
 await until("!!thread&&thread.busy&&!thread.turnKey&&!!thread.channelKey")
 ok('首条已收，运行交替尚无回复和尚无可用轮次',len(calls())==1 and not calls()[0]['now']and not await L('.assistant .message-body').count())
 await submit('回复前补充')
 ok('轮次尚不可证，原位留稿，零投递零上传',len(calls())==1 and len(sends)==1 and not wire.count('openUpload') and await L(retry).count()==1)
 await tap(retry);await idle()
 ok('本人第一次点重试仍无可用轮次，不提交',len(calls())==1 and len(sends)==1 and await L(retry).count()==1)
 # 手机选件会自动插入一次，桌面鼠标选件仍须人工录入。
 await text('下条草稿 ' if phone else '下条草稿 [文件1.txt]')
 await add('选择',[('下条.txt','text/plain',b'next-draft')])
 ok('引用恰好一次且归属正确',await ev("phone=>draft().text==='下条草稿 [文件1.txt]'&&(draft().autoRefs?.length||0)===(phone?1:0)",phone))
 cfg(fence=2,turn=8,tool=True)
 await tap(retry);await idle()
 ok('首次回复之前本人点一次，取同一历史当前可插话轮，只投一次',len(calls())==2 and calls()[-1]['now'] and calls()[-1]['turn']==8 and calls()[-1]['target']==calls()[0]['target']and sends[-1]['text']=='回复前补充' and not sends[-1]['files'] and not await L('.assistant .message-body').count())
 ok('插话证据、同一会话历史与本人操作号准确对应',sends[0]['id']!=sends[1]['id']and sends[0]['chat']==sends[1]['chat'] and await L('.mine .delivery').count()==2 and '已插话' in await L('[data-op="'+sends[1]['id']+'"]').inner_text()and not await L(retry).count())
 ok('新稿与待发附件均在，未混送，未生成重复气泡',await ev("()=>draft().text==='下条草稿 [文件1.txt]'&&draft().files[0].name==='下条.txt'") and not wire.count('openUpload') and len(await records())==2)
 await shot('回复前插话及新稿')
 await tap('.chip [data-cmd=remove]')
 cfg(fence=2,turn=8,noTurn=True);await tick()
 await submit('跨轮检查')
 cfg(fence=3,turn=9,tool=True)
 scenario['holdSend']=asyncio.Event();await tap(retry);await until('post&&!!sending?.submitted')
 cfg(fence=3,turn=10,tool=True);scenario.pop('holdSend').set();await idle()
 ok('查证后再换轮，原生调用前拒投，原稿仍在',len(calls())==2 and await L(retry).count()==1 and await L('#input').input_value()=='跨轮检查')
 cfg(fence=3,turn=10,prompt=True);await tap(retry);await idle()
 ok('原生待答请求不代答、不投',len(calls())==2 and await L(retry).count()==1)
 cfg(fence=3,turn=10,tool=True);await tap(retry);await idle()
 ok('限制解除后仅本人再点才投给刚核实的新轮',len(calls())==3 and calls()[-1]['turn']==10 and calls()[-1]['now'] and not await L(retry).count())
 # Simulate a click in the gap after the composer appears but before
 # obtaining a structured history snapshot. No native identifier is invented.
 await text('未取得原历史的草稿')
 await ev("()=>{thread=null;$('send').click()}")
 await idle()
 ok('无原始快照时点击未调用原生',len(calls())==3)
 cfg(fence=4,turn=11,epoch='different-history');await tick()
 if await L(retry).count():await tap(retry);await idle()
 if await L('#send').is_enabled():await tap();await idle()
 crossed=len(calls())!=3
 observed=await records()
 if '--before-fix' in sys.argv:
  ok('修正前判定是否借用后来的历史代次',True)
 else:
  ok('原始快照缺失绝不与新历史拼接，保留文本可核对',not crossed and len(observed)==3 and await L('#input').input_value()=='未取得原历史的草稿')
 ok('不请求任何外部资源，没有页面异常或代答',not offsite and not errs and not set(wire)&{'replay','new','command','setTuning','deliverReply'})
 await shot('原始历史未确认')
 (out/(tag+'.json')).write_text(json.dumps(dict(cases=tests,entry=sys.argv[4],browser='WebKit'if '--webkit'in sys.argv else 'Chrome',viewport=tag,crossed=crossed,calls=calls(),received=len(observed),offsite=offsite,errors=errs),ensure_ascii=False,indent=2))
 print('before-first-reply',tag,len(tests),'crossed',crossed)
spec.check_recovery=before
runpy.run_path(str(suite/'browser.py'),run_name='__main__')
