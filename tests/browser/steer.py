"""Isolated dual entry workflow. Only the runtime and login are fixtures."""
from loop import put_config
import asyncio,hashlib,json,sys
from pathlib import Path
async def check_steer(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,out):
 ev=p.evaluate;L=p.locator;phone=tag=='手机'
 def cfg(**v):
  put_config(home,json.dumps(dict(steerTest=True,**v)))
 def log():
  f=home/'rpc.ndjson'
  return [json.loads(x)for x in f.read_text().splitlines()]if f.exists()else []
 def calls():return [x for x in log() if x['method']=='agent.send']
 async def until(s):await p.wait_for_function('()=>'+s)
 async def idle():await until("session&&online&&!post&&!activeFetch&&screen==='chat'&&!!thread&&!!$('input')")
 async def tick():await idle();await ev('()=>sync(false,false)');await idle()
 async def go(name):
  await ev("name=>{const b=bots.find(b=>b.name===name);navigate(b,b.chats.find(c=>c.home).key)}",name);await idle()
 async def text(s):await L('#input').fill(s);await L('#input').focus()
 async def tap():
  if phone:await L('#send').tap()
  else:await L('#send').click()
 async def submit(s):
  await text(s);await tap();await idle()
 async def label():return await L('#chat-log .delivery span').last.inner_text()
 async def hold(key,fn):
  event=asyncio.Event();scenario[key]=event;await fn()
  await until("post&&!!document.querySelector('.provisional .delivery')")
  return event
 def release(k):
  scenario.pop(k).set()
 codex,claude='设计助手','文案助手'
 if '--old' in sys.argv:
  cfg(queued=True);await go(codex);await text('基准样本')
  scenario['holdSend']=asyncio.Event();await tap();await until('post')
  ok('156 等网络时输入框只读，无待发消息',await ev("()=>$('input').readOnly&&!document.querySelector('#chat-log .mine')"))
  await shot('基准发送等待');release('holdSend');await idle()
  ok('156 忙时未传 now，原生只能按默认方式排队',len(calls())==1 and not calls()[0]['now'])
  (out/(tag+'.json')).write_text(json.dumps({'checks':tests,'calls':log()},ensure_ascii=False,indent=2))
  print('156 synthetic baseline reproduced');return
 cfg(wait=True);await go(codex)
 if phone:
  await ev((Path(__file__).resolve().parent/'viewport.js').read_text())
  await ev("()=>sim(482,32,0)")
 await text('合成重复样本')
 await ev("""()=>{
 const t=$('input');window.firstEditor=t;
 t.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
 t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:229,ctrlKey:true,isComposing:true,bubbles:true}));
 t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));$('send').click()
 }""")
 ok('中文候选回车及合成未结束的点击不投递',not sends and not await ev("()=>post"))
 await ev("()=>$('input').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))")
 await hold('holdSend',tap)
 ok('阻断网络回执前在消息旁显示发送中',not calls() and '发送中' in await label() and await L('.provisional .bubble').inner_text()=='合成重复样本')
 ok('触屏或鼠标点击原位保焦，输入框可续写',await ev("()=>$('input')===firstEditor&&document.activeElement===firstEditor&&!firstEditor.readOnly&&!firstEditor.value"))
 await shot('发送中')
 await ev("()=>{$('send').click();$('send').click();send()}")
 await text('下一条草稿')
 await ev("()=>$('input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,repeat:true,bubbles:true}))")
 release('holdSend');await idle()
 ok('连点只投一次，确认后下一稿和焦点保留',len(calls())==1 and await ev("()=>$('input')===firstEditor&&document.activeElement===firstEditor&&draft().text==='下一条草稿'"))
 ok('Codex 生成中 now 且原生同轮 steer 证据才显示已插话',calls()[0]['agent']=='codex' and calls()[0]['now'] and '已插话' in await label())
 ok('本地气泡与准确历史条目合一',await L('#chat-log .mine').count()==1 and not await L('.provisional').count())
 await text('合成重复样本')
 await L('#input').press('Control+Enter' if phone else 'Enter');await idle()
 ok('快捷键同文再次发送，两次独立原生操作和回执',len(calls())==2 and await ev("()=>new Set(thread.entries.map(x=>x.outgoing)).size===2&&thread.entries.every(x=>!!x.outgoing)") and await L('#chat-log .mine .delivery').count()==2)
 ok('重复提交同编号只返回原收件状态',await ev("x=>api('send',x).then(r=>r.status)",sends[0]) in ['accepted','timed_out','success'] and len(calls())==2)
 ok('同编号不同内容拒绝',await ev("x=>api('send',{...x,text:'不同内容'}).catch(e=>e.code)",sends[0])=='duplicate' and len(calls())==2)
 await shot('同文独立回执')
 cfg(tool=True,wait=True);await go(claude);await submit('工具中补充')
 ok('Claude 工具执行中的同轮插话',calls()[-1]['agent']=='claude' and calls()[-1]['tool'] and calls()[-1]['now'] and '已插话' in await label())
 cfg(queued=True,queueOnly=True);await tick();await submit('只排队')
 ok('只排队能力不传 now，收到排队回执',not calls()[-1]['now'] and '已排队' in await label())
 cfg(queued=True);await submit('原生暂缓插入')
 ok('虽请求插话仍按实际排队回执显示',calls()[-1]['now'] and '已排队' in await label() and await L('.provisional').count()==2)
 await shot('原生排队')
 cfg(release=True,wait=True);await tick()
 ok('队列释放用原始队列号和指纹合入历史',not await L('.provisional').count() and '已插话' in await label() and await L('.mine').count()==3)
 cfg(noEvidence=True,shared=True);await submit('已接收但无插话证明')
 ok('受理和共享轮次本身不算插话或已读','已接收' in await label() and '已插话' not in await label() and '已读' not in await label())
 cfg(other=True);await submit('窄窗口变轮')
 ok('提交后发现归属变化提示核对，不冒认当前轮插话','归属轮次有变' in await label() and '已插话' not in await label())
 cfg(working=False);await tick();await submit('闲时普通提交')
 ok('空闲时不强制插入',not calls()[-1]['now'] and '已接收' in await label())
 cfg(turn=2,tool=True);await tick()
 old=len(calls());await text('保留原件 [文件1.psd]')
 await ev("()=>chooseQuote(thread.entries.at(-1).key)")
 original=b'PSD-lab'+bytes(1100000)
 await add('选择',[('合成 样本.psd','',original)])
 await hold('holdPart',tap)
 await until("!!document.querySelector('.delivery:last-child')&&sending.label.includes('已传')")
 ok('附件进度显示在待发气泡旁', '已传' in await label() and '合成 样本.psd' in await L('.provisional .bubble').inner_text())
 await shot('上传');cfg(turn=3,tool=True);release('holdPart');await idle()
 ok('上传期间跨轮拒发，保留正文、文件和引用',len(calls())==old and '轮次已变化' in await label() and await ev("()=>draft().files.length===1&&!!draft().quote&&draft().text.includes('文件1')"))
 await shot('跨轮拦截')
 cfg(turn=3,refuse=True);await tap();await idle()
 ok('明确拒收保留可重试原稿',len(calls())==old+1 and '失败' in await label() and await ev("()=>!!draft().quote&&draft().files.length===1"))
 cfg(turn=3);await tap();await idle()
 ref=(await records())[-1]['refs'][0]
 ok('本人再次点击单次重试，原始字节和引用均保留',ref['sha256']==hashlib.sha256(original).hexdigest() and ref['label']=='[文件1.psd]' and len(calls())==old+2 and sends[-1]['quote']['key'] and await L('.chip').count()==0)
 old=len(calls());cfg(turn=3,prompt=True);await submit('原生授权不代答')
 ok('原生待处理请求不代答不插话',len(calls())==old and '原生请求' in await label())
 cfg(turn=3,noTurn=True);await tick();await text('无轮次');await tap();await idle()
 ok('忙但没有可核实轮次时保留草稿不投递',len(calls())==old and await L('#input').input_value()=='无轮次')
 cfg(turn=3);await tick()
 foreign=sends[0]['turnKey']
 ok('其他助手和会话的轮次编号不能挪用',await ev("""key=>api('send',{...context(),id:id(),files:[],text:'合成错投',turnKey:key,now:true}).catch(e=>e.code)""",foreign)=='turn' and len(calls())==old)
 ok('旧页面缺轮次凭据时不能直接提交',await ev("()=>api('send',{...context(),id:id(),files:[],text:'合成无轮次'}).catch(e=>e.code)")=='turn' and len(calls())==old)
 cfg(turn=3,working=False);await submit('已结束的轮次')
 ok('点击时在忙而核对时已空闲，不回落普通投递',len(calls())==old and '轮次已变化' in await label())
 cfg(turn=3,refuse=True);await tick();await text('失败旧稿');await hold('holdSend',tap);await text('保留新稿');release('holdSend');await idle()
 ok('在途失败不覆盖已经写好的下一稿',await L('#input').input_value()=='保留新稿' and await L('[data-cmd=recoverSend][data-id="'+sends[-1]['id']+'"]').count()==1)
 await text('');await L('[data-cmd=recoverSend][data-id="'+sends[-1]['id']+'"]').click()
 ok('点击取回失败原稿',await L('#input').input_value()=='失败旧稿')
 cfg(turn=3);await text('切换前的消息');await hold('holdSend',tap)
 await ev("name=>{const b=bots.find(b=>b.name===name);navigate(b,b.chats.find(c=>c.home).key)}",codex)
 await until("bot().name==='设计助手'&&!!thread");await text('别的会话草稿')
 ok('在途切换会话不泄露气泡', '切换前的消息' not in await L('#feed').inner_text())
 release('holdSend');await idle()
 ok('投递仍是原助手，返回不跳转也不覆盖其他草稿',calls()[-1]['target']==claude and await L('#input').input_value()=='别的会话草稿')
 await go(claude)
 ok('回到原会话按操作合并',await L('.mine .message-body').filter(has_text='切换前的消息').count()==1)
 cfg(turn=3,lose=True)
 await submit('丢失收件回执');n=len(calls())
 check=lambda k:L('[data-cmd=querySend][data-id="'+k+'"]');lost=sends[-1]['id']
 ok('原生收件后超时为待核对并保留原稿', '结果待核对' in await L('[data-op="'+lost+'"] span').inner_text() and await check(lost).count()==1 and await L('[data-cmd=showSend]').count()==1)
 await shot('结果待核对')
 raw=await ev("()=>JSON.stringify(sessionStorage)")
 ok('浏览器储存不含正文、文件名和原生轮次',not any(s in raw for s in ['丢失收件','合成 样本','turn-3','别的会话']))
 await p.reload();await idle();await tick()
 ok('刷新后恢复待核对记录且从未重发',len(calls())==n and await check(lost).count()==1)
 await check(lost).click();await until("![...queries.values()].some(q=>q.pending)&&!activeFetch")
 ok('手动核对只查原编号，now 选项一致，历史不重复',len(calls())==n and log()[-1]=={'method':'inspect','agent':'claude','now':True} and await L('.mine .message-body').filter(has_text='丢失收件回执').count()==1 and not await check(lost).count())
 cfg(turn=3)
 # Consume the real HTTPS/HTTP response in the isolated browser, then drop
 # it before the app sees it. The browser retains its pinned loopback TLS.
 await ev("""()=>{const real=window.fetch;window.fetch=async (path,init)=>{
  const r=await real(path,init);
  if(path==='/api'&&JSON.parse(init.body).action==='send'){
   window.fetch=real;await r.arrayBuffer();throw new TypeError('lab connection lost')
  }
  return r
 }}""")
 await text('连接丢失');await tap();await until('!online||!post&&!!thread')
 if not await ev('()=>online'):await ev('()=>sync(true,false)')
 await idle();await tick()
 ok('HTTP 回执丢失只重连读取，未多投',len(calls())==n+1 and await L('.mine .message-body').filter(has_text='连接丢失').count()==1 and await L('.provisional').count()==0)
 cfg(turn=3,overlap=True);await tick()
 before=await ev("()=>thread.entries.map(e=>e.key)")
 await ev("()=>loadOlder()");await idle();await tick()
 ok('向前翻页重叠和轮询未增加消息或回执',before==await ev("()=>thread.entries.map(e=>e.key)") and len(calls())==n+1)
 if '--with-previews' in sys.argv:
  from scenes import World,png
  w=World(home);dest=w.dir/'例图.png';file=w.dir/'核验页.html';key='1-0'
  data=png((20,80,146),120,60)
  w.put(dest,data);w.say(key,'合成过程展示');w.look(key,dest,data)
  w.put(file,'<!doctype html><html><body><h1>合成网页</h1><img src="例图.png"></body></html>')
  w.say(key,f'合成稿 [核验页](<{file}>)')
  cfg(turn=3,tool=True,scenes=True);await tick()
  await until("thread.entries.some(e=>e.scene)&&!!document.querySelector('.deliver [data-cmd=preview]')")
  await ev("()=>{window.sceneItem=$('chat-log').querySelector('.picture');window.htmlItem=$('chat-log').querySelector('.deliver [data-cmd=preview]')}")
  await text('双预览在场的插话');await hold('holdSend',tap)
  ok('待发气泡不重建两种预览节点',await ev("()=>sceneItem.isConnected&&htmlItem.isConnected"))
  release('holdSend');await idle();await tick()
  ok('历史合并保留图片和网页事件各一份',await ev("""()=>sceneItem.isConnected&&htmlItem.isConnected&&thread.entries.filter(e=>e.scene).length===1&&
   document.querySelectorAll('.deliver [data-cmd=preview]').length===1&&thread.entries.filter(e=>e.text==='双预览在场的插话'&&e.outgoing).length===1"""))
  await L('#chat-log .picture').first.click();await until("modal?.type==='gallery'");await shot('交叉图片')
  await L('#modal [data-cmd=close]').first.click();await idle()
  await L('#chat-log .deliver [data-cmd=preview]').first.click();await until("modal?.shown&&!!document.querySelector('.page-sheet iframe')")
  ok('合入后网页隔离预览与相对图片真实加载',await ev("""async()=>{const d=document.querySelector('.page-sheet iframe').contentDocument;const m=d.querySelector('img');await m.decode();return d.body.innerText.includes('合成网页')&&m.naturalWidth===120}"""))
  await shot('交叉网页');await L('#modal [data-cmd=close]').first.click();await idle()
  ok('预览后未重复投递',len(calls())==n+2 and await L('.mine .message-body').filter(has_text='双预览在场的插话').count()==1)
 # Upload disconnect before send. Retain the actual File and resume only
 # after the person clicks, then verify the hash at the receiving boundary.
 cfg(turn=3);await tick();old=len(calls());scenario.update(cut=True,blocks=[])
 await text('断线附件 [文件1.ai]');await add('选择',[('断线 样本.ai','application/octet-stream',original)])
 await tap();await until('!online||weak')
 if await ev('online'):
  ok('上传短断禁发保附件',await ev("()=>weak&&$('send').disabled&&draft().files.length===1"))
  await ev("()=>{lastService=Date.now()-46000;return sync(true,false)}")
 await until('!online');scenario['down']=False
 await ev('()=>sync(true,false)');await idle()
 ok('上传断线，重连保留原文件及正文且未自动补发',len(calls())==old and await ev("()=>draft().text.includes('断线附件')&&draft().files.length===1"))
 await tap();await idle()
 ok('用户手动续传从已核实位置继续且只投一次',len(calls())==old+1 and scenario['blocks']==[0,1048576,1048576]and(await records())[-1]['refs'][0]['sha256']==hashlib.sha256(original).hexdigest())
 cfg(turn=3,lose=True);await submit('同文双待核对');await submit('同文双待核对')
 requests=[s['id']for s in sends[-2:]]
 old=len(calls())
 ok('同文两条待确认，各自保留核对入口',requests[0]!=requests[1] and [await check(k).count() for k in requests]==[1,1])
 for j,k in enumerate(reversed(requests)):
  await L('[data-cmd=querySend][data-id="'+k+'"]').click();await until("![...queries.values()].some(q=>q.pending)&&!activeFetch")
  assert len(calls())==old and sum([await check(key).count() for key in requests])==1-j
  assert await ev("([i,id])=>thread.entries.filter(e=>e.text==='同文双待核对')[i].outgoing===id",[1-j,k])
 ok('按相反顺序核对仍一一匹配，正文无重复且无再次投递',await L('.mine .message-body').filter(has_text='同文双待核对').count()==2)
 cfg(turn=3,failed=True);await submit('本轮处理未完成');await tick()
 ok('已接收后的处理失败不能重复提交','本轮未成功完成' in await label() and not await L('[data-cmd=redo],[data-cmd=retrySend]').count())
 old=len(calls())
 ok('旧版已接收重发入口被拦截',await ev("previous=>api('redo',{...context(),previous,id:id()}).catch(e=>e.code)",sends[-1]['id'])=='receipt' and len(calls())==old)
 cfg(turn=3,edited=True);await submit('测试指纹不一致')
 ok('已编辑载荷不可误归入旧回执','结果待核对' in await L('[data-op="'+sends[-1]['id']+'"] span').inner_text() and not await ev("()=>thread.entries.at(-1).outgoing"))
 cfg(turn=3,wrong=True);await submit('原生目标不符')
 ok('原生返回错误会话不得当作已接收','结果待核对' in await L('[data-op="'+sends[-1]['id']+'"] span').inner_text() and not await ev("()=>thread.entries.at(-1).outgoing"))
 ok('未调用新建、中断、修改模型或公开服务' ,not any(x in wire for x in ['new','command','setTuning']) and not offsite and not errs)
 ok('页面未泄露原生编号',await ev("()=>!JSON.stringify(thread).match(/turnItem|item-3|payloadFingerprint|operationId|clientMessageId|turn-3/)&&!$('feed').innerText.includes('已读')"))
 result={'entry':sys.argv[4],'viewport':tag,'browser':'WebKit' if '--webkit'in sys.argv else 'Chrome','cases':tests,'calls':log(),'received':len(await records()),'queries':len(scenario.get('lookups',[])),'external':offsite,'errors':errs}
 (out/(tag+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=2))
 print(tag,result['entry'],result['browser'],len(tests),'passed',len(calls()),'synthetic attempts')
