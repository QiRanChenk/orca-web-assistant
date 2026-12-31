"""Local browser -> isolated HTTP service -> synthetic, byte-checking receiver.
Only used via tests/browser.py --office-chat --auto-refs. No native client or live account.
"""
from loop import put_config
import sys,asyncio,hashlib,json,zlib,struct,base64
def image():
 def chunk(key,data):
  return struct.pack('>I',len(data))+key+data+struct.pack('>I',zlib.crc32(key+data))
 raw=b''.join(b'\0'+b''.join(bytes((46+x,100+y,163+x//2)) for x in range(112)) for y in range(78))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',112,78,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
def label(n,f):
 ext=f[0].rpartition('.');return '[文件'+str(n)+('.'+ext[2] if ext[0] else '')+']'
def encode(data):return [[n,t,base64.b64encode(b).decode()]for n,t,b in data]
def digest(b):return hashlib.sha256(b).hexdigest()
A='应用助手'
B='设备助手'
PNG=('配色样张.png','image/png',image())
TXT=('内部说明','',b'fixture-without-extension\n')
PDF=('合成文档.PDF','application/octet-stream',b'%PDF-1.4\nsynthetic only\n%%EOF\n')
async def verify(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,OUT,TARGET):
 ev=p.evaluate;L=p.locator;phone=tag=='手机';before='--before-refs'in sys.argv;wk='--webkit'in sys.argv
 compat=json.loads((TARGET/'release.json').read_text())['version']=='6.2.3'
 captures={};proof=[];role=sys.argv[4];active='WebKit' if wk else 'Chromium'
 async def wait(condition,timeout=12000):await p.wait_for_function('()=>'+condition,timeout=timeout)
 async def click(q):await (q.tap() if phone else q.click())
 async def focus(a,b=None):
  await ev("([a,b])=>{const t=$('input');t.focus({preventScroll:true});t.setSelectionRange(a,b)}",[a,b if b!=None else a])
 async def write(text,a,b=None):
  await L('#input').fill(text);await focus(a,b)
 async def count(n):
  await wait("!draft().loading&&draft().files.length==="+str(n))
 async def state():
  return await ev("""()=>{const t=$('input');return {text:t.value,draft:draft().text,selection:[t.selectionStart,t.selectionEnd],focus:t===document.activeElement,
  files:draft().files.map(f=>[fileOrder.get(f),f.name]),marks:draft().autoRefs?.map(r=>[r.at,r.label])||[],owner:bot().name,
  labels:[...document.querySelectorAll('.up-ref small')].map(b=>b.textContent.split(' · ')[0]),note:$('up-note').innerText,hidden:document.hidden,parked}}""")
 async def expect(why,text,caret=None,focused=False):
  s=await state()
  if s['text']!=text or s['draft']!=text or caret!=None and s['selection']!=[caret,caret]or focused and not s['focus']:
   raise AssertionError((why,text[:120],caret,{k:(v[:140]if isinstance(v,str)else v)for k,v in s.items()}))
  ok(why)
 async def capture(name):
  await wait("$('toast').hidden");await p.wait_for_timeout(180);captures[name]=await state()
  await shot(name)
 async def ordinary(name=A):
  await ev("""name=>{const b=bots.find(b=>b.name===name);navigate(b,b.chats.find(c=>!c.home&&!c.closed)?.key||b.chats[0].key)}""",name)
  await wait("screen==='chat'&&online&&!activeFetch&&!post&&!!thread?.turnKey&&!!$('input')")
 async def fresh(name=A):
  await ev("name=>startDraft(bots.find(b=>b.name===name))",name)
  await wait("screen==='new'&&!tuned()?.loading&&!!tuned()?.models?.length&&!!$('input')")
 async def model(agent):
  await L('#tuneBtn').click()
  await L('[data-cmd=setProvider][data-id='+agent+']').click()
  await wait("!tuned().loading&&tuned().agent==='"+agent+"'")
  await L('[data-cmd=setModel][data-id="'+('gpt-6.3-astra'if agent=='codex'else'claude-opus-5-6')+'"]').click()
  await L('[data-cmd=setEffort][data-id="'+('high'if agent=='codex'else'medium')+'"]').click()
  await L('#input').press('Escape')
 async def office(name):
  if phone:await click(L('#bar [data-cmd=drawer]'))
  await click(L('#rail [data-cmd=office]'))
  await wait("!!office?.instance&&online&&session&&!post&&!activeFetch&&!modal")
  if compat:
   await click(L('#officeStage [data-act=people]'))
   await click(L('#officeStage .person-row').filter(has_text=name).locator('button.row[data-person]'))
  else:await click(L('#officeStage .roster .quick').filter(has_text=name))
  await wait("!!desk&&screen==='new'&&bot().name==='"+name+"'&&!!$('input')&&!tuned()?.loading&&!!desk.person.work[0]?.note")
 async def pick():
  async with p.expect_file_chooser()as event:await click(L('[data-cmd=files]'))
  return await event.value
 async def choose(chooser,files):
  await chooser.set_files([dict(name=a,mimeType=t,buffer=d)for a,t,d in files])
 async def pause(long=False):
  await ev("""slow=>{window.labHidden=true;document.dispatchEvent(new Event('visibilitychange'));
    if(slow){lastService=Date.now()-47500;parkedAt=Date.now()-47500}}""",long)
 async def foreground():
  await ev("""()=>{window.labHidden=false;document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))}""")
 async def shortPick(files,old=0,slow=False):
  i=wire.count('snapshot')
  await ev("()=>{window.labOld=$('input');window.labDoc=draft()}")
  chooser=await pick()
  await pause(slow)
  if slow:
   q=scenario['holdResume']=asyncio.Event();h=scenario['hitResume']=asyncio.Event()
   await foreground()
   await asyncio.wait_for(h.wait(),5)
  try:
   await choose(chooser,files)
   await wait("!!picked?.files?.length||!parked||!session",2500)
   ok('选件返回期间未写入隐藏或核验中的编辑器',await ev("n=>parked&&picked?.files?.length>0&&draft().files.length===n",old))
  finally:
   if slow:q.set()
  if not slow:await foreground()
  await wait("online&&!parked&&!!$('input')&&!activeFetch&&!picked")
  await count(old+len(files))
  ok('返回沿用同份授权草稿',await ev("()=>labDoc===draft()"))
  if not compat:
   ok('短切不换节点，长离只补一次核验',await ev("()=>labOld===$('input')")and wire.count('snapshot')-i==int(slow))
 async def receipt(text,parts,name,expected_count):
  rows=await records();req=sends[-1]
  assert len(rows)==expected_count,(len(rows),expected_count,await state())
  r=rows[-1]
  ok('原会话与收件目标匹配 '+name,r['bot']==name and not r['home']and req['text']==text==r['body'])
  ok('每个有效编号仅对应一份上传和独立原件',[x['number'] for x in req['files']]==[i for i,f in parts] and
     len(parts)==len(r['refs'])==len({a['slot']for a in r['refs']}))
  for ref,(n,f) in zip(r['refs'],parts):
   ok('引用、原名、大小和原件摘要一致 '+label(n,f),ref['label']==label(n,f) and ref['name']==f[0] and ref['bytes']==len(f[2])and ref['sha256']==digest(f[2]))
  ok('正文无本地绝对路径',all(v not in r['body'] for v in ('file://','/Users/','/private/','C:\\')))
  proof.append(dict(target=name,body=r['body'],refs=r['refs'],numbers=[i for i,f in parts],destination=digest(r['destination'].encode())[:10]))
 def save():
  ok('没有页面异常或站外请求',not errs and not offsite)
  info=dict(baseline=before,role=role,engine=active,viewport=p.viewport_size,version=json.loads((TARGET/'release.json').read_text())['version'],script=digest((TARGET/'web/app.js').read_bytes()),
    checks=tests,total=len(tests),captured=captures,received=proof,allRequests=len(sends),allStarts=wire.count('new'),errors=errs,offsite=offsite)
  (OUT/'results.json').write_text(json.dumps(info,ensure_ascii=False,indent=1))
  print(info['version'],role,active,tag,len(tests),'passed',len(proof),'verified synthetic deliveries',flush=True)
 await p.emulate_media(color_scheme='light',reduced_motion='reduce')
 await ev("""()=>{
  window.labHidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>labHidden});
  if(document.querySelector('#officeStage')===null){
   const getContext=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(t,...rest){return t.includes('webgl')?null:getContext.call(this,t,...rest)};
  }
 }""")
 await ordinary()
 if '--auto-refs-edges'in sys.argv:
  return await edge_cases(**locals())
 for index,(title,left,right,files,name) in enumerate([
   ('普通会话','请核对','，给出修改建议。',[PNG,TXT],A),
   ('新建会话','请比较','，列出关键差异。',[('原图.png','image/png',PNG[2]),PDF],A),
   ('办公室','请检查','，整理成一份清单。',[('拍摄样本.png','image/png',PNG[2]),TXT],B)]):
  if index==1:await fresh();await model('codex')
  if index==2:await office(B);await model('claude')
  await write(left+right,len(left))
  if phone and before and index==2:
   # The sealed scene resets selection on hide. Record the real outcome
   # separately, then use a foreground chooser to isolate the missing label.
   chooser=await pick();await pause()
   await choose(chooser,files);await p.wait_for_timeout(100)
   captures['隐藏时办公室']=await ev('()=>({parked,selected:!!desk,picked:!!picked,editor:!!$("input")})')
   await foreground();await wait("!parked&&online")
   if not await ev('!!desk'):
    await click(L('#officeStage .roster .quick').filter(has_text=name))
    await wait("!!desk&&!!$('input')&&!tuned()?.loading")
   captures['短切原稿']=await state()
   if not captures['短切原稿']['files']:
    await focus(len(left));await choose(await pick(),files)
   await count(len(files))
  elif phone:await shortPick(files,slow=(index==1 or index==2 and '--slow-desk'in sys.argv) and not compat)
  else:await add('粘贴',files)
  labels=''.join(label(i+1,f)for i,f in enumerate(files))
  wanted=left+('' if before else labels)+right
  await capture(title)
  ok(title+' 附件卡片顺序对应', (await state())['labels']==[label(i+1,f)for i,f in enumerate(files)])
  if before:
   await expect(title+' 复现基线仅添加卡片',wanted)
   continue
  pos=len(left+labels)
  await expect(title+' 自动引用一次，保留光标两侧及焦点',wanted,pos,True)
  await p.keyboard.insert_text('的内容')
  wanted=left+labels+'的内容'+right
  await expect(title+' 可以紧接着写正文',wanted,pos+3,True)
  if index==0:
   # Press an existing shortcut after automatic admission.
   await click(L('.up-ref').first)
   wanted=wanted.replace(right,label(1,files[0])+right)
   await expect('手动再次引用只增加一个编号',wanted,len(wanted)-len(right),True)
   scenario['busy']=True
   gate=scenario['holdPart']=asyncio.Event()
  ok('选件与输入没有上传或代发',len(sends)==index and wire.count('openUpload')==index*2)
  await click(L('#send'))
  if index==0:
   try:
    await wait('post&&sending?.m?.transferring')
    await L('#input').focus();await p.keyboard.insert_text('下一条独立草稿')
    if not compat:await pause();await foreground()
    await expect('上传中继续输入与短切不影响原稿','下一条独立草稿',len('下一条独立草稿'),True)
   finally:gate.set()
  await wait("!post&&!activeFetch&&online&&!!$('input')")
  await receipt(wanted,list(enumerate(files,1)),name,index+1)
  if index==0:
   await expect('429 后重试保留后续文字，无二次插号','下一条独立草稿')
   ok('原件两次加一次分块重试',wire.count('appendUpload')==3)
  if index==2:await wait("!!desk&&screen==='chat'&&!!thread?.entries.some(x=>x.text==='合成应答')");await capture('收件后')
 if not before:ok('三个不同会话，两次明确创建，各送一次',len({m['destination']for m in proof})==3 and len(sends)==3 and wire.count('new')==2)
 else:ok('基线未发送、不创建',not sends and not wire.count('new'))
 save()

async def edge_cases(*,ev,L,p,phone,ok,tests,wait,focus,write,state,count,click,expect,pick,choose,
                     add,capture,receipt,records,home,sends,save,fresh,ordinary,pause,foreground,wire,**unused):
 # Controlled clipboard events keep synthetic files, including intentionally
 # bad File objects, on this page. No access to the OS clipboard.
 await ev("""()=>{
  window.labPacket=(files,text='')=>{
   const packet={files,items:[],getData:k=>k==='text/plain'?text:'',types:files.length?['Files','text/plain']:['text/plain']};
   const event=new Event('paste',{bubbles:true,cancelable:true});
   Object.defineProperty(event,'clipboardData',{value:packet});
   $('input').dispatchEvent(event);return event.defaultPrevented;
  };
  window.labMake=(name,text,bad)=>{
   const f=new File([text],name);
   const read=f.slice.bind(f);
   if(bad==='hold')f.slice=(...args)=>({arrayBuffer:()=>new Promise(resolve=>{
    window.labRelease=()=>resolve(read(...args).arrayBuffer())
   })});
   if(bad==='fail')f.slice=()=>({arrayBuffer:async()=>{throw Error('mock')}})
   if(bad==='huge')Object.defineProperty(f,'size',{value:1073741825});
   return f;
  };
  window.labSignal=type=>$('input').dispatchEvent(new CompositionEvent(type,{bubbles:true}));
  window.labType=(text,composing=false)=>{
   const t=$('input'),event={bubbles:true,inputType:composing?'insertCompositionText':'insertText',isComposing:composing,data:text};
   t.dispatchEvent(new InputEvent('beforeinput',event));
   t.setRangeText(text,t.selectionStart,t.selectionEnd,'end');t.dispatchEvent(new InputEvent('input',event));
  };
 }""")
 async def remove(n):
  await click(L('.chip').filter(has_text='[文件'+str(n)).locator('[data-cmd=remove]'))
 async def paste(files):return await add('粘贴',files)
 async def typed(s):await p.keyboard.insert_text(s)
 await write('甲乙',1)
 ok('非文件文字粘贴仍走浏览器默认行为',not await ev("()=>labPacket([],'这是一段纯文本')"))
 ok('纯本地路径不由浏览器粘贴',await ev(r"()=>labPacket([],'file:///Users/mock/not-an-attachment')"))
 await expect('无文件不插入','甲乙',1)
 c=await pick()
 await ev("()=>picker.dispatchEvent(new Event('cancel'))")
 await expect('取消不动原草稿和光标','甲乙',1)
 ok('取消释放选择，未添加附件',await ev("()=>!picked&&!draft().files.length"))
 await write('例[文件1.x]尾',1)
 await ev(r"""()=>{
  window.labRelease=null;
  const a=labMake('同名.x','first','hold');
  labPacket([a,labMake('出错.dat','bad','fail'),labMake('超限.xyz','x','huge'),labMake('/Users/mock/不应泄漏','x'),labMake('同名.x','second')],'照片\nfile:///Users/mock/private');
  labPacket([labMake('无扩展名','plain')],'C:\\private\\samples');
 }""")
 await wait("!!labRelease")
 ok('头部读取未完成不能抢先发送',await ev("()=>$('send').disabled&&draft().loading===2"))
 await typed('准备');await ev('()=>labRelease()');await count(3)
 base='例[文件1.x][文件2.x][文件3]准备[文件1.x]尾'
 await expect('慢读、重复粘贴、拒绝、同名和无后缀连续编号，后输入的文字完整',base,base.index('准备')+2,True)
 ok('拒绝项不占号、剪贴板的路径未入正文', (await state())['labels']==['[文件1.x]','[文件2.x]','[文件3]'])
 await click(L('.up-ref').first)
 base=base.replace('准备','准备[文件1.x]')
 await expect('同文再次点选可重复',base)
 await ev("()=>{draft().files.reverse();chips()}")
 await remove(1)
 base=base.replace('[文件1.x]','',1)
 await expect('只移除该原件的自动引用，同名手写句及手动引用保留',base)
 await focus(base.index('.x')+1,base.index('.x')+2)
 await typed('z');base=base.replace('2.x','2.z')
 await remove(2);await expect('手工改过的标签脱离自动处理',base)
 i=base.index('[文件3]');await focus(i,i+5)
 await p.keyboard.press('Backspace');await typed('[文件3]')
 await remove(3);await expect('手删再写的同文不可自动删除',base)
 await focus(len(base))
 recovered=('出错.dat','',b'newly readable')
 await paste([recovered,TXT]);base+='[文件4.dat][文件5]'
 await focus(0);await typed('前言。');base='前言。'+base
 await remove(5);base=base[:-5]
 await expect('前方插入中文后准确移除，重试获新编号',base)
 await focus(len(base))
 again=('出错.dat','application/octet-stream',b'different bytes with same name')
 await paste([again]);base+='[文件6.dat]'
 await ev("()=>{draft().files.reverse();chips()}")
 await expect('视觉重排不修改正文',base)
 await capture('手工编辑与重排')
 def cfg(**fields):put_config(home,json.dumps(fields))
 cfg(refuse=True)
 await click(L('#send'));await wait("!post&&!activeFetch&&!!draft().failedId")
 ok('拒收留稿，未投递',len(sends)==1 and not await records())
 await expect('明确拒收后文本没有第二次插入',base)
 cfg()
 await click(L('#send'));await wait('!post&&!activeFetch&&online')
 await receipt(base,[(4,recovered),(6,again)],A,1)
 ok('按本人重试沿用原编号及原件上传',len(sends)==2 and sends[-1]['files']==sends[-2]['files'] and wire.count('openUpload')==4 and wire.count('appendUpload')==2)
 await write('甲乙',1)
 await ev("""()=>{labSignal('compositionstart');labPacket([labMake('照片.jpg','sim')]);labType('中',true)}""")
 await p.wait_for_timeout(70)
 await expect('拼音合成中不打断候选','甲中乙')
 await ev("()=>{labSignal('compositionend');labType('文')}")
 await count(1)
 await expect('合成完成后跟随最终光标','甲中文[文件1.jpg]乙',len('甲中文[文件1.jpg]'),True)
 await remove(1);await expect('移除自动引用保留中文','甲中文乙')
 await write('文字',1)
 await ev("""()=>labPacket([labMake('读不到.abc','x','fail'),labMake('/tmp/mock-hidden','x')])""")
 await count(0)
 summary=(await state())['note']
 ok('读失败、无效文件和本地路径均不会插号或泄漏', '读不到' in summary and '文件名无效' in summary and 'mock-hidden'not in summary)
 await expect('全被拒时原文保留','文字',1)
 await write('甲'*17998,17998)
 await ev("""()=>labPacket([labMake('没有空间.xyz','x')])""");await count(0)
 ok('达到字数上限拒绝整件并提示，原稿不截断',await ev("()=>draft().text==='甲'.repeat(17998)&&$('up-note').textContent.includes('字数不足')"))
 await write('选区前这段原文选区后',3,7)
 await paste([TXT])
 await expect('自动插入保留所选原文，按选区活动端继续写','选区前这段原文[文件2]选区后',12)
 await remove(2)
 await write('前后',1)
 await ev("""()=>labPacket([labMake('混排.AI','a')],'说明')""");await count(1)
 await expect('正常图文混合在原位置先保留文字再跟标签','前说明[文件3.AI]后')
 await remove(3)
 await write('同一浏览器文件',7)
 await ev("""()=>{const f=labMake('两次.tmp','x');labPacket([f,f])}""")
 await count(2)
 await expect('两次提交同一 File 对象也分别编号','同一浏览器文件[文件4.tmp][文件5.tmp]')
 await remove(4);await remove(5)
 await expect('相邻多个标记依次移除无残影','同一浏览器文件')
 await write('原稿',1)
 await add('拖放',[PDF]);await expect('拖入保留原有手工插号行为','原稿')
 await remove(6)
 await choose(await pick(),[TXT]);await count(1)
 await expect('选择器仅在窄屏或触控自动插号','原[文件7]稿'if phone else'原稿')
 await remove(7)
 await write('原稿',1)
 await ev("""()=>{window.labRelease=null;labPacket([labMake('延迟.psd','sample','hold')])}""")
 await wait("!!labRelease");await fresh(B)
 await write('下一位助手的草稿',4)
 await ev("()=>labRelease()")
 await wait("![...drafts.values()].some(x=>x.loading)")
 await expect('迟到内容未写入第二位助手草稿','下一位助手的草稿',4)
 await ordinary()
 await expect('返回原会话只写入一次，保留光标','原[文件8.psd]稿',len('原[文件8.psd]'))
 await remove(8)
 await focus(1)
 await ev(r'''()=>{
  const f=labMake('有效.奇异','content'),ev=new Event('paste',{bubbles:true,cancelable:true});
  const clipboardData={files:[f],items:[{kind:'file',getAsFile:()=>null},{kind:'file',getAsFile:()=>f}],
   getData:k=>k==='text/plain'?'已复制：/Users/mock/samples':'',types:['Files']};
  Object.defineProperty(ev,'clipboardData',{value:clipboardData});$('input').dispatchEvent(ev);
 }''')
 await count(1);await expect('短 FileList 不拿邻项补位、路径不入正文','原[文件9.奇异]稿')
 await remove(9)
 await write('前后',1)
 await ev('''()=>{
  window.labRelease=null;labSignal('compositionstart');
  labPacket([labMake('慢速','x','hold')]);labType('拼',true);
  labSignal('compositionend');labType('音')
 }''')
 await wait('!!labRelease');await p.wait_for_timeout(60);await ev('()=>labRelease()')
 await count(1)
 await expect('慢读取在输入法结束后才完成也不拆字','前拼音[文件10]后',9)
 await remove(10)
 if phone:
  await write('请看。',2)
  chooser=await pick();await pause();await foreground();await wait("online&&!parked&&!!$('input')")
  await choose(chooser,[PNG,PNG]);await count(2)
  await expect('先回前台再返回 FileList，两份同名照片各一处','请看[文件11.png][文件12.png]。',len('请看[文件11.png][文件12.png]'),True)
  await remove(11);await remove(12);await expect('先选后删与再次拍照不残留编号','请看。')
 await write('前后',1)
 await ev('''()=>labPacket(Array.from({length:21},(_,i)=>labMake('同名','f'+i)))''')
 await count(20)
 start=13 if phone else 11
 refs=''.join('[文件'+str(i)+']'for i in range(start,start+20))
 await expect('超出配额的第 21 件不占号也不写入','前'+refs+'后',len(refs)+1)
 ok('配额反馈与已接纳清单一致', '20 件'in (await state())['note']and len((await state())['marks'])==20)
 await fresh(B);await focus(4)
 chooser=await pick();await fresh(A);await write('另一份新稿',2)
 await choose(chooser,[PDF]);await wait("!picked&&![...drafts.values()].some(x=>x.loading)")
 await expect('原生选择器迟到不写入新助手编辑器','另一份新稿',2)
 await fresh(B)
 await expect('返回助手核对原选件和原文','下一位助[文件1.PDF]手的草稿'if phone else'下一位助手的草稿')
 ok('选择切换不代发或另开会话',len(sends)==2 and wire.count('new')==0)
 await fresh(A)
 await ev("""()=>{window.labRelease=null;labPacket([labMake('权限.xyz','x','hold')])}""")
 await wait("!!labRelease")
 await ev("""()=>{window.labStale=draft();pruneDrafts({bots:bots.filter(b=>b.key!==botId)});labRelease()}""")
 await wait('!labStale.loading')
 ok('模拟撤权后原对象和新草稿均未接纳在途文件',await ev("()=>!labStale.files.length&&!labStale.text.includes('[文件')&&labStale!==draft()&&!draft().files.length"))
 save()
