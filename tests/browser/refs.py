"""Full UI-to-receiver lab, with no live credentials, production network or desktop."""
from pathlib import Path
import hashlib,base64,json,sys
HERE=Path(__file__).resolve().parent
async def check_refs(p,home,tag,tests,shot,wire,ok,records,add,sends,errs,offsite,out,source):
 ev=p.evaluate;L=p.locator;phone=tag=='手机';wk='--webkit'in sys.argv
 engine='WebKit' if wk else 'Chrome'
 logs={};inboxes=[]
 if phone:await p.set_viewport_size(dict(width=363,height=722))
 await ev((HERE/'viewport.js').read_text())
 await ev((HERE/'gestures.js').read_text())
 async def wait(expr):await p.wait_for_function('()=>'+expr)
 async def capture(name):
  if phone:
   await p.screenshot(path=str(out/(tag+'-'+name+'.png')),clip=dict(x=0,y=73,width=363,height=393))
  else:await shot(name)
 async def write(t,a,b=None):await ev('args=>writeHere(...args)',[t,a,a if b is None else b])
 async def locate(i=0,part=''):return await ev('args=>positionCard(...args)',[i,part])
 async def tap(i=0,part=''):
  pos=await locate(i,part)
  if phone:await p.touchscreen.tap(**pos)
  else:await p.mouse.click(**pos)
  await ev('stable()')
 async def observed(name,expected,caret,strict=True):
  await ev('stable()')
  m=await ev('measure()');text=m.pop('text');logs[name]=m
  ok(name+' 文字与光标',text==expected and m['selection']==[caret,caret] and m['unchangedDraft'])
  ok(name+' 输入区聚焦并在可视范围内',m['focus']=='input' and not m['issues'])
  if strict:
   ok(name+' 按下至松开持续聚焦',m['blur']==m['out']==m['refocus']==0 and all(e[2]=='input' for e in m['events']))
  return m
 async def emit(text,sources,numbers):
  if phone:await ev('sim(722)')
  n=len(sends);opened=wire.count('openUpload');appended=wire.count('appendUpload')
  await L('#send').click()
  await wait("!post&&!activeFetch&&online&&!!$('input')")
  allrows=await records()
  assert len(allrows)==len(sends)==n+1,(len(allrows),len(sends),await L('#up-note').inner_text())
  row=allrows[-1];req=sends[-1]
  assert req['text']==text and row['body'].endswith(text) and row['bot']=='文案助手' and not row['home']
  assert [x['number'] for x in req['files']]==numbers
  assert wire.count('openUpload')-opened==wire.count('appendUpload')-appended==len(sources)
  assert len(set(x['slot'] for x in row['refs']))==len(row['refs'])==len(sources)
  for ref,(name,typ,data),num in zip(row['refs'],sources,numbers):
   assert ref['label']=='[文件'+str(num)+Path(name).suffix+']' and ref['name']==name and ref['bytes']==len(data) and ref['sha256']==hashlib.sha256(data).hexdigest()
  assert await ev("()=>!draft().files.length&&!draft().text&&thread.entries.at(-1).files.length") == len(numbers)
  inboxes.append(dict(body=row['body'],numbers=numbers,refs=row['refs'],opens=len(sources),appends=len(sources)))
  ok(('已有' if n else '新建')+' 逐字节收件，原件各上传一次，标签和编号一致')
 def encode(img):return base64.b64decode(img.split(',')[1])
 pictures=await ev("""()=>['#195a86','#205c49','#574496'].map((c,i)=>{
  const a=document.createElement('canvas');a.width=48;a.height=56;
  const g=a.getContext('2d');g.fillStyle=c;g.fillRect(0,0,48,56);
  g.fillStyle='white';g.font='24px sans-serif';g.fillText(String(i+1),15,34);return a.toDataURL('image/jpeg')})""")
 pic=[('相同文件名_'+('演示图片_'*8)+'.jpg','image/jpeg',encode(j)) for j in pictures]
 noext=('说明原件','application/octet-stream',b'no-extension-156')
 txt=('补充.TXT','text/plain',b'new after removal')
 await ev("()=>startDraft(bots.find(b=>b.name==='文案助手'))")
 await wait("screen==='new'&&online&&!post&&!activeFetch&&tuned()?.models?.length&&!tuned().loading")
 await add('选择',[pic[0],pic[1],noext])
 await write('前文选区后文',2,4)
 if phone:await ev('sim(393,73,32)')
 await ev('beginAudit()')
 await tap(0,' img');m=await observed('短文缩略图选区','前文[文件1.jpg]后文',2+len('[文件1.jpg]'))
 ok('有真实按下与抬起事件',all(any(e[0]==s and e[1] for e in m['events']) for s in (['touchstart','touchend'] if phone else ['pointerdown','pointerup'])))
 await tap(0,' .up-name');await tap(1);await tap(2)
 body='前文[文件1.jpg][文件1.jpg][文件2.jpg][文件3]后文'
 await observed('同件两次同名与无后缀',body,len(body)-2)
 await p.keyboard.insert_text('接着写');body=body[:-2]+'接着写后文'
 await observed('紧随其后继续输入',body,len(body)-2)
 await wait("$('toast').hidden");await capture('新建引用')
 await tap(0,'remove')
 m=await observed('移除不改正文',body,len(body)-2);assert m['numbers']==[2,3]
 await add('选择',[pic[2]])
 await tap(2,' img');body=body[:-2]+'[文件4.jpg]'*(2 if phone else 1)+'后文'
 m=await observed('再加同名不重号',body,len(body)-2);assert m['numbers']==[2,3,4]
 # Explicit user edit: remove the obsolete references, keep a lookalike literal.
 body='[文件2.jpg]与[文件3]，对照[文件2.jpg]和[文件4.jpg]，示例[文件88.jpg]。'
 await write(body,0);await tap(0,' img');body='[文件2.jpg]'+body
 await observed('首字符引用',body,len('[文件2.jpg]'))
 ok('插入阶段无上传和投递',not sends and 'openUpload' not in wire)
 await emit(body,[pic[1],noext,pic[2]],[2,3,4])
 await wait("screen==='chat'&&!!thread")
 await L('#feed [data-cmd=view]').first.click()
 await wait("modal?.type==='gallery'")
 await L('#modal [data-cmd=close]').first.click()
 ok('历史图片仍可预览且不写输入区',await ev("()=>!modal&&!draft().text&&!draft().files.length"))
 dl=L('#feed .record-file [data-cmd=download]').first
 async with p.expect_download(timeout=7000) as dl_info:await dl.click()
 download=await dl_info.value;download_path=await download.path()
 ok('历史普通文件仍可下载',download_path.read_bytes()==noext[2] and not await L('#input').input_value())
 await L('#feed .picture + .file-name [data-cmd=quoteFile]').first.click();await wait("!!draft().quote?.file")
 await add('选择',[pic[0]]);await write('保留[文件1.jpg]和文本',2)
 if phone:await ev('sim(393,73,32)')
 await ev('beginAudit()')
 await tap(0);await tap(0,'remove')
 await observed('移除尾件保持手写及自动编号','保留[文件1.jpg][文件1.jpg]和文本',2+len('[文件1.jpg]'))
 if phone:await ev('sim(722)')
 await L('#send').click()
 ok('已引用的历史附件不会接管移除的末尾编号',len(sends)==1 and '重号' in await L('#toast').inner_text())
 await L('#feed [data-cmd=quote]').first.click();await wait("!!draft().quote&&!draft().quote.file")
 await ev("n=>$('input').setSelectionRange(n,n)",len('保留[文件1.jpg]'))
 await add('选择',[pic[1],txt])
 if phone:await ev('sim(393,73,32)')
 await ev('beginAudit()')
 extra='[文件2.jpg][文件3.TXT]'if phone else ''
 m=await observed('清空再选不串号','保留[文件1.jpg]'+extra+'[文件1.jpg]和文本',len('保留[文件1.jpg]'+extra))
 ok('历史引用与新编号保留',m['numbers']==[2,3] and await ev('()=>!!draft().quote'))
 await gestures(p,phone,wk,ev,ok,write,observed,tap,locate,capture,logs)
 await write('另请参照，保留其他内容。',4);await ev('beginAudit()');await tap(1);await tap(0,' img');await tap(1)
 text='另请参照[文件3.TXT][文件2.jpg][文件3.TXT]，保留其他内容。'
 await observed('旧会话交错引用',text,text.index('，'))
 assert await ev('()=>!!draft().quote')
 await emit(text,[pic[1],txt],[2,3])
 ok('历史消息引用仍附在正文之前',inboxes[1]['body'].startswith('[引用自'))
 ok('无外联和页面错误',not offsite and not errs)
 data=dict(engine=engine,kind=tag,role=sys.argv[4],events=logs,received=inboxes,tests=tests,errors=errs,offsite=offsite,
           source={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (source/'web').iterdir()if f.is_file()})
 (out/'引用.json').write_text(json.dumps(data,ensure_ascii=False,indent=1))
 print(tag,engine,len(tests),'passed',len(inboxes),'synthetic deliveries',flush=True)
async def gestures(p,phone,wk,ev,ok,write,observed,tap,locate,shot,logs):
 cd=await p.context.new_cdp_session(p) if not wk else None
 text='甲乙丙丁';ref='[文件2.jpg]'
 await write(text,1)
 await ev('beginAudit()')
 pos=await locate(0)
 async def sendtouch(action,pos=None):
  await cd.send('Input.dispatchTouchEvent',{'type':'touch'+action,'touchPoints':[{**pos,'id':0}] if pos else []})
 if phone and not wk:
  await sendtouch('Start',pos)
  assert await ev("document.activeElement===$('input')&&$('input').value==='甲乙丙丁'")
  await sendtouch('Cancel')
  await observed('真实触摸取消',text,1)
  await sendtouch('Start',pos);await p.wait_for_timeout(620);await sendtouch('End')
  await observed('真实触摸长按',text,1)
  await sendtouch('Start',{**pos,'x':262})
  for x in range(240,24,-21):await sendtouch('Move',{**pos,'x':x})
  await sendtouch('End');await p.wait_for_timeout(480)
  m=await observed('真实触摸横滑',text,1)
  ok('确有横向滚动',m['strip'][2]>60)
 elif phone:
  # WebKit exposes tap only in Playwright. Exercise the cancellation paths
  # separately using DOM events and mark them distinct from genuine taps.
  await ev("""async({x,y})=>{
    const q=document.elementFromPoint(x,y);
    const fire=(s,pos=x)=>q.dispatchEvent(new PointerEvent('pointer'+s,{pointerId:123,isPrimary:true,pointerType:'touch',clientX:pos,clientY:y,bubbles:true,cancelable:true}));
    fire('down');fire('cancel');fire('up');
    fire('down');fire('move',x+26);fire('up');
    fire('down');await new Promise(r=>setTimeout(r,580));fire('up');
    $('attachments').scrollLeft=$('attachments').scrollWidth;await stable();
  }""",pos)
  m=await observed('WebKit DOM 取消移位长按',text,1)
  ok('WebKit 附件条可独立滚动',m['strip'][2]>60)
 else:
  await p.mouse.move(**pos);await p.mouse.down()
  assert await ev("document.activeElement===$('input')&&$('input').value==='甲乙丙丁'")
  await p.mouse.move(pos['x']+30,pos['y']);await p.mouse.move(**pos);await p.mouse.up()
  await p.mouse.down();await p.wait_for_timeout(580);await p.mouse.up()
  await observed('鼠标拖回及长按',text,1)
 await ev('beginAudit()')
 await tap(0)
 await observed('取消后下一次正常轻触',text[0]+ref+text[1:],1+len(ref))
 await write(text,1)
 await ev('beginAudit()')
 if cd:
  await cd.send('Input.imeSetComposition',dict(text='拼音',selectionStart=2,selectionEnd=2))
 else:
  await ev("""()=>{const t=$('input');t.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:''}));t.setRangeText('拼音',1,1,'end');
   t.dispatchEvent(new InputEvent('input',{inputType:'insertCompositionText',data:'拼音',bubbles:true,isComposing:true}))}""")
 if phone:await ev('sim(337,93,42)')
 await tap(0)
 ok('组词未提交前不打断预编辑',await ev("$('input').value==='甲拼音乙丙丁'&&draft().text===$('input').value"))
 if cd:
  await cd.send('Input.insertText',{'text':'输入法'})
 else:
  await ev("""()=>{const t=$('input');t.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'输入法'}));t.setRangeText('输入法',1,3,'end');
   t.dispatchEvent(new InputEvent('input',{inputType:'insertText',data:'输入法',bubbles:true}))}""")
 await p.wait_for_timeout(45)
 await observed('中文组词提交后插入','甲输入法'+ref+'乙丙丁',4+len(ref))
 await p.keyboard.insert_text('继续')
 await observed('合成后继续编辑','甲输入法'+ref+'继续乙丙丁',6+len(ref))
 await p.emulate_media(color_scheme='light')
 if phone:await ev('sim(393,73,32)')
 await write('长'*17997,63)
 await ev('beginAudit()')
 await tap(0);await observed('上限不截断','长'*17997,63)
 await write('长'*18000,63,63+len(ref))
 await tap(0)
 await observed('上限刚好替换','长'*63+ref+'长'*(18000-63-len(ref)),63+len(ref))
 if not phone:
  for key in ['Enter','Space']:
   await write(text,1,3);await ev('beginAudit()')
   await p.keyboard.press('Shift+Tab');await p.keyboard.press('Shift+Tab')
   assert await ev("document.activeElement.matches('.up-ref')")
   await p.keyboard.press(key)
   await observed('键盘'+key,'甲[文件3.TXT]丁',1+len('[文件3.TXT]'),False)
   ok('键盘'+key+' 明确回编辑器且不发送',await ev('()=>!post&&!!draft().quote'))
 await p.emulate_media(color_scheme='dark')
 long='\n'.join('请核对这一页。' if n==18 else '第'+str(n)+'行，保留原文。' for n in range(1,81))
 a=long.index('这一页');b=a+3
 await write(long,a,b)
 await ev("async()=>{$('feed').scrollTop=21;followCaret($('input'));await stable()}")
 await ev('beginAudit()')
 start=await ev('measure()');logs['中段插入前']={k:v for k,v in start.items()if k!='text'}
 await p.wait_for_function("()=>$('toast').hidden")
 await shot('长文引用前')
 await tap(0,' img')
 result=long[:a]+ref+long[b:]
 m=await observed('长文中段选区',result,a+len(ref))
 def visible(m):
  y=m['line']*17+m['pad']
  return 0<m['scroll']<m['max'] and m['scroll']<=y+2 and m['scroll']+m['height']>=y+m['line']-2
 ok('第 18 行光标可见且页面没有跳动',visible(m) and m['vv']==start['vv'] and abs(m['history'][0]-start['history'][0])<2)
 await shot('长文引用后')
 if phone:
  for args in [(326,95,42),(393,73,32),(722,0,0),(393,0,73)]:
   await ev('args=>sim(...args)',args)
   q=await observed('视口'+str(args),result,a+len(ref))
   assert visible(q)
  ok('地址栏、键盘与整页位移变化后长文中段可见')
