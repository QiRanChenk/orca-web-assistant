"""Two synthetic native delivery transcripts. No project, identity or customer content."""
import hashlib,io,json,os,time,zipfile,uuid
from pathlib import Path
from scenes import World,png
sha=lambda b:hashlib.sha256(b).hexdigest()
async def check_text(p,home,tag,tests,shot,wire,ok,errs,offsite,out,source):
 ev=p.evaluate;L=p.locator;candidate='function attest(' in(source/'lib/messages.cjs').read_text();w=World(home)
 D=home/'Documents/合成设计/例册/final';K='0-0';KM='0-1';suspect=[]
 async def spy(r):
  if r.url.endswith('/api')and'json'in(r.headers.get('content-type')or''):
   try:
    value=await r.text()
    if str(home)in value or '/Documents/合成设计' in value:suspect.append('private')
   except Exception:pass
 p.on('response',spy)
 idle=lambda:p.wait_for_function('()=>session&&online&&!activeFetch')
 go=lambda b,c=0:ev("([b,c])=>{const x=bots.find(v=>v.name===b);navigate(x,x.chats[c].key)}",[b,c])
 def proof(k,t,rows,note=None):
  turn=dict(kind='turn',turnItemId=str(uuid.uuid4()))
  def push(body):
   w.add(k,body)
   w.rows[k][-1]['turnScope']=turn;w.save()
  ls='\n'.join(str(d.parent)+':\n-rw-------  1 demo local  '+str(d.stat().st_size)+' Dec 30 15:30 '+(str(d) if d.suffix=='.png'else d.name) for d in rows)
  push(dict(kind='tool-call',state='completed',callId=str(uuid.uuid4()),output=dict(head=ls,truncated=False)))
  if note:push(dict(kind='bot-item-note',by='bot',entries=[dict(uid=w.book,number=1,event='commented',question=dict(id='e1'),text=f'交付在 `{D}`',images=[dict(name=note.name,bytes=note.stat().st_size)])]))
  push(dict(kind='message',role='assistant',state='completed',blocks=[dict(type='text',text=t)]))
 # An 83.8 MB DEFLATE archive, like the delivery under test. Other matrix cells
 # exercise exactly the same paths with smaller payloads.
 heavy=tag=='桌面'
 docs=[(f'{n:02d} 合成画册（修订稿）.docx',os.urandom(2_700_000 if heavy else 2400+n))for n in range(1,32)]
 buf=io.BytesIO()
 with zipfile.ZipFile(buf,'w',zipfile.ZIP_DEFLATED,compresslevel=1)as z:
  for n,d in docs:z.writestr('合成册/'+n,d)
 w.put(D/'Word'/docs[4][0],b'z'*len(docs[4][1]));w.put(D/'PDF预览/未交付.pdf',b'%PDF-1.4')
 Z=w.put(D/'合成画册.zip',buf.getvalue());P=w.put(D/'色彩对照（浅色 和 深色）.png',png((65,124,181),900,500,2))
 root=home/'Documents/合成设计/模拟函件';M=w.put(root/'final/山海，版本二，供核对.msg',b'opaque-fixture-'+os.urandom(32768))
 B=w.put(root/'work/正文示意.png',png((43,115,140),720,490,3))
 text=f'合成样张已整理好。\n\n文件在 `{D}`：\n\n- 压缩包：`{Z}`\n- 单份 Word：`{D}/Word`\n- PDF 预览：`{D}/PDF预览`\n- 配色对比图：`{P}`'
 msg=f'这是隔离验收用的合成文件。\n\n**文件**\n\n- MSG：`{M}`。\n- 预览图（不含封面）：`{B}`'
 proof(K,text,[Z],P);proof(KM,msg,[M,B]);w.say('1-0',msg)
 first=L('#feed .chat-message').first
 async def view(b,c=0):
  await go(b,c);await p.wait_for_function("()=>thread&&thread.entries.length===1&&!activeFetch");await idle();await first.wait_for();await first.scroll_into_view_if_needed();await p.wait_for_timeout(430)
 async def fetch(loc,name,data):
  async with p.expect_download(timeout=70000)as saved:await loc.click()
  v=await saved.value;q=Path(await v.path());assert v.suggested_filename==name;assert sha(q.read_bytes())==sha(data)
 async def picture(pic,path,width):
  await pic.locator('.inline-delivery-thumb img').wait_for(timeout=7500)
  ok('原消息真实缩略图已加载',await pic.locator('.inline-delivery-thumb img').evaluate('n=>n.complete&&n.naturalWidth>0'))
  await pic.locator('.inline-delivery-thumb').click();await L('.artboard img').wait_for()
  ok('点击缩略图打开对应原图',await ev("()=>document.querySelector('.artboard img').naturalWidth")==width)
  await L('#modal [data-cmd=zoom]').first.click();await p.wait_for_function("()=>!!document.querySelector('.zoomed .artboard img')")
  await shot('对照图放大'if width==900 else'正文图放大')
  await fetch(L('#modal [data-cmd=download]'),path.name,path.read_bytes());ok('放大后原名下载一致');await L('#modal [data-cmd=close]').first.click()
 await view('设计助手')
 await p.wait_for_function("()=>!$('toast')||$('toast').hidden");await ev("()=>$('feed').scrollTop=0");await p.wait_for_timeout(130)
 if not candidate:
  await shot('旧档案');ok('旧版重现目录路径遮蔽','本机路径'in await first.inner_text())
  await view('设计助手',1);await shot('旧函件');s=await first.inner_text()
  ok('旧版重现逗号处截断与残片','本机路径'in s and '版本二，供核对.msg'in s)
  (out/(tag+'.json')).write_text(json.dumps(dict(旧版=True,项目=tests,通过=len(tests)),ensure_ascii=False));return tests
 t=await first.inner_text()
 ok('原位目录与文件顺序正确',[t.index(x)for x in['final','合成画册.zip','单份 Word','PDF 预览','PDF预览','配色对比图','色彩对照（浅色 和 深色）.png']]==sorted(t.index(x)for x in['final','合成画册.zip','单份 Word','PDF 预览','PDF预览','配色对比图','色彩对照（浅色 和 深色）.png']))
 ok('无路径或括号残片',not any(x in t for x in['本机路径','`','](','/Users',str(home)]))
 ok('可按原目录展开 PDF，首次显示不预读',await first.locator('.explorer',has_text='PDF预览').count()==1 and '未交付.pdf' not in t)
 ok('窄屏无横向溢出',await ev("()=>document.documentElement.scrollWidth<=innerWidth&&$('feed').scrollWidth<=$('feed').clientWidth+1"))
 pic=first.locator('.deliver:not(.folder):not(.d-inside .deliver)',has_text='色彩对照').first
 await pic.locator('.inline-delivery-thumb img').wait_for(timeout=7000);await shot('新档案');await pic.scroll_into_view_if_needed();await shot('图片与目录')
 zipcard=first.locator('.deliver:not(.folder):not(.d-inside .deliver)',has_text='合成画册').first
 start=time.time();await fetch(zipcard.locator('[data-cmd=download]'),Z.name,Z.read_bytes());ok('完整 ZIP 原名与字节匹配')
 duration=round(time.time()-start,3)
 await picture(pic,P,900)
 word=first.locator('.deliver.folder',has_text='31 件').first;await word.locator('[data-cmd=folder]').click();ok('仅显示来自交付 ZIP 的 31 份',await word.locator('.d-inside .deliver').count()==31 and '来自已交付 ZIP' in await word.inner_text())
 item=word.locator('.d-inside .deliver',has_text=docs[4][0]);await item.scroll_into_view_if_needed();await shot('目录展开')
 await fetch(item.locator('[data-cmd=download]'),docs[4][0],docs[4][1]);ok('解码原始 DEFLATE 文档，忽略同名同长本地替身')
 w.say(K,'再补一句');await ev("()=>sync(false,false)");await idle();ok('收到后续回复仍保持展开',await word.locator('.d-inside').is_visible())
 await ev("()=>chooseQuote(thread.entries.find(e=>e.refs?.length===5).key)");q=await L('.quote-strip').inner_text();ok('引用没有原路径和标记','本机路径'not in q and'\ue010'not in q);await L('[data-cmd=unquote]').click()
 await view('设计助手',1)
 msgcard=first.locator('.deliver',has_text=M.name).first
 pngcard=first.locator('.deliver',has_text=B.name).first
 await pngcard.locator('.inline-delivery-thumb img').wait_for(timeout=7000)
 body=await first.inner_text();await shot('新函件')
 ok('MSG 全名与内部两个逗号，外部句号保留',M.name in body and '本机路径'not in body and str(home)not in body and body.count(M.name)==1 and '。'in body)
 ok('MSG 没有打开和预览操作',await msgcard.locator('button').count()==1 and await msgcard.locator('[data-cmd=download]').count()==1)
 await fetch(msgcard.locator('[data-cmd=download]'),M.name,M.read_bytes());ok('MSG 附件原名下载，字节一致')
 await picture(pngcard,B,720)
 await view('文案助手');ok('别的助手转述同一路径无入口',await first.locator('.deliver').count()==0)
 await view('设计助手',1);ok('切回原会话仍可用',await first.locator('.deliver').count()==2)
 time.sleep(.02);w.put(B,png((18,61,90),720,490,1));await ev("()=>{last=0;return sync(true,false)}");await idle()
 ok('同名替换后标明有改动，给当前版本','交付后有改动，下载的是当前版本'in await first.inner_text())
 ok('接口未泄露本机路径',not suspect)
 await ev("async()=>{await manage()}");await L('.botlist').wait_for();await L('[data-cmd=unselect]').click();await L('[data-cmd=apply]').click();await p.wait_for_function("()=>session&&!bots.length&&!activeFetch&&!modal")
 ok('撤权后清空',await L('#feed .deliver').count()==0)
 ok('无脚本错误或意外请求',not errs and not offsite)
 (out/(tag+'.json')).write_text(json.dumps(dict(引擎='WebKit'if'--webkit'in __import__('sys').argv else'Chrome',通过=len(tests),项目=tests,zipBytes=Z.stat().st_size,zipSeconds=duration,documentCount=31,synthetic=True),ensure_ascii=False,indent=1))
 return tests
