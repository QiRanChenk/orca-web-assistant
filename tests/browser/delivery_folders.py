"""Isolated two-chat UI cases. Only generated sample records and test documents."""
import io,zipfile,json,sys,time,uuid,hashlib,os
from pathlib import Path
from scenes import World
from delivery_inline import alpha
def pdf():
 st='BT /F1 24 Tf 50 260 Td (Nature Workshop - 01) Tj ET\n'
 body=['<</Type/Catalog/Pages 2 0 R>>','<</Type/Pages/Kids[3 0 R]/Count 1>>','<</Type/Page/Parent 2 0 R/MediaBox[0 0 430 330]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>','<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',f'<</Length {len(st)}>>\nstream\n{st}endstream']
 doc='%PDF-1.4\n';offsets=[]
 for i,item in enumerate(body):
  offsets.append(len(doc));doc+=f'{i+1} 0 obj\n{item}\nendobj\n'
 return (doc+'xref\n0 6\n0000000000 65535 f \n'+''.join(f'{o:010d} 00000 n \n'for o in offsets)+f'trailer<</Size 6/Root 1 0 R>>\nstartxref\n{len(doc)}\n%%EOF\n').encode()
async def verify(p,home,tag,tests,shot,wire,ok,errs,offsite,out,source):
 ev=p.evaluate;L=p.locator;w=World(home);old='--old-delivery'in sys.argv;phone=tag=='手机'
 D=home/'Documents/Projects/design/合成交付/合成课堂/final';P=D.parent/'插画/final'
 docs={f'{i:02d} 合成样稿.docx':(f'文稿{i}'.encode()*141) for i in range(1,7)}
 a=io.BytesIO()
 with zipfile.ZipFile(a,'w') as z:
  for name,v in docs.items():
   w.put(D/'Word'/name,v);z.writestr('Word/'+name,v)
   w.put(D/'PDF预览'/name.replace('.docx','.pdf'),pdf())
  z.writestr('版面样本.bin',os.urandom(2*1024*1024+50))
 zfile=w.put(D/'6份样稿Word.zip',a.getvalue());poster=w.put(D/'6份样稿总览-合成.png',alpha(412,230))
 unknown={name:w.put(D/name,b'new opaque file'+bytes([0,255])) for name in ['样本.craftboard','独立文件']}
 w.put(D/'.excluded.txt','exclude');w.put(D/'凭据/token.txt','exclude')
 imgs=[w.put(P/n,alpha(326+idx*10,140+idx*15,idx==1))for idx,n in enumerate(['A-图形-加圆点-透明底.png','圆点图形-单独-透明底.png','A-图形-加圆点-封面图.png'])]
 def push(k,body):
  w.add(k,body);w.rows[k][-1]['turnScope']=dict(kind='turn',turnItemId=k);w.save()
 push('0-0',dict(kind='tool-call',state='completed',callId=str(uuid.uuid4()),output=dict(head=str(D)+':\n-rw-------  1 demo local  '+str(poster.stat().st_size)+' Dec 30 15:30 '+poster.name,truncated=False)))
 def say(k,t):push(k,dict(kind='message',role='assistant',state='completed',blocks=[dict(type='text',text=t)]))
 say('0-0',f'已整理好 6 份活动资料。\n\n文件在 `{D}`：\n\n- 压缩包（可直接转发）：`{zfile}`\n- 单份 Word：`{D}/Word`\n- PDF 预览：`{D}/PDF预览`\n- 总览图：`{poster}`')
 say('0-1',f'圆点已经放好，三个版本如下。\n\n文件：\n\n- 透明底 PNG（放进画册）：`{imgs[0]}`\n- 独立圆点，可以单独用：`{imgs[1]}`\n- 封面效果，供排版核对：`{imgs[2]}`')
 msg=L('#feed .chat-message').first
 async def show(i):
  await ev("i=>{const b=bots.find(v=>v.name==='设计助手');navigate(b,b.chats[i].key)}",i)
  await p.wait_for_function("()=>thread?.entries.length===1&&!activeFetch&&!!document.querySelector('#feed .chat-message')")
  await p.wait_for_timeout(350);await p.wait_for_function("()=>!$('toast')||$('toast').hidden");await ev("()=>$('feed').scrollTop=0");await p.wait_for_timeout(120)
  ok('网页与响应均无真实绝对路径',not await ev("h=>JSON.stringify(thread).includes(h)||$('feed').innerText.includes(h)",str(home)))
 async def click(l):
  if phone:await l.tap()
  else:await l.click()
 async def download(btn,name,v=None):
  async with p.expect_download(timeout=18000)as saved:await click(btn)
  d=await saved.value;data=Path(await d.path()).read_bytes()
  ok('下载原名及原字节 '+name,d.suggested_filename==name and (v==None or v==data));return data
 async def checkWidth():
  ok('无横向溢出',await ev("()=>document.documentElement.scrollWidth<=innerWidth&&$('feed').scrollWidth<=$('feed').clientWidth+1"))
 await show(0)
 await msg.locator('.inline-delivery-thumb img').wait_for(timeout=8000);await checkWidth()
 await shot('文档原消息')
 if old:
  ok('ZIP 被旧版多余的同轮证明拦截','同轮交付记录不足' in await msg.inner_text() and not await msg.locator('[data-cmd=listDir]').count())
 else:
  ok('压缩包和三目录原地可用',await msg.locator('.explorer').count()==3)
  await download(msg.locator('.deliver',has_text=zfile.name).locator('[data-cmd=download]'),zfile.name,zfile.read_bytes())
  word=msg.locator('.explorer').nth(1)
  await click(word.locator('[data-cmd=listDir]'));await word.locator('.d-inside .deliver').nth(5).wait_for()
  await word.scroll_into_view_if_needed();await checkWidth();await shot('Word展开')
  for i,(name,v) in enumerate(docs.items()):await download(word.locator('.d-inside .deliver').nth(i).locator('[data-cmd=download]'),name,v)
  await click(word.locator('[data-cmd=listDir]'))
  folder=msg.locator('.explorer').nth(2)
  await click(folder.locator('[data-cmd=listDir]'));await folder.locator('.d-inside .deliver').nth(5).wait_for()
  await folder.scroll_into_view_if_needed();await checkWidth();await shot('PDF展开')
  await click(folder.locator('[data-cmd=preview]').first);await L('#modal .pdf img').first.wait_for()
  await shot('PDF预览');await click(L('#modal [data-cmd=close]').first)
  for i,x in enumerate(sorted((D/'PDF预览').iterdir())):await download(folder.locator('.d-inside .deliver').nth(i).locator('[data-cmd=download]'),x.name,x.read_bytes())
  await click(folder.locator('[data-cmd=listDir]'))
  main=msg.locator('.explorer').first
  archive=await download(main.locator('[data-cmd=zipDir]'),'final.zip')
  with zipfile.ZipFile(io.BytesIO(archive))as z:
   ok('整目录带子目录逐字节，排除隐藏与凭据',z.testzip()==None and set(z.namelist())=={'Word/','PDF预览/',zfile.name,poster.name,*unknown}|{str(x.relative_to(D)) for t in ['Word','PDF预览']for x in(D/t).iterdir()}and all(z.read(n)==(D/n).read_bytes()for n in z.namelist()if not n.endswith('/')))
  await click(main.locator('[data-cmd=listDir]').first);first=main.locator('.d-inside .explorer',has_text='Word').first
  for key,item in unknown.items():
   card=main.locator('.d-inside .deliver',has_text=key).last
   await card.wait_for()
   ok('未识别格式只供下载 '+key,await card.locator('button').count()==1 and await card.locator('button').inner_text()=='下载')
   await download(card.locator('[data-cmd=download]'),key,item.read_bytes())
  await card.scroll_into_view_if_needed();await shot('其他文件下载')
  await click(first.locator('[data-cmd=listDir]'));await first.locator('.deliver').nth(5).wait_for()
  await first.scroll_into_view_if_needed();await checkWidth();await shot('目录层次')
 await show(1)
 if old:
  ok('三图旧版均被缩短',(await msg.inner_text()).count('…/')==3)
  await shot('三张图')
 else:
  await msg.locator('.inline-delivery-thumb img').nth(2).wait_for(timeout=7500)
  await checkWidth();await shot('三张图')
  for i,x in enumerate(imgs):
   await click(msg.locator('.inline-delivery-thumb').nth(i));await L('#modal .artboard img').wait_for()
   ok('原图尺寸',await L('#modal .artboard img').evaluate('e=>e.naturalWidth')==326+i*10)
   await click(L('#modal [data-cmd=zoom]').first);await L('#modal .zoomed .artboard img, #modal.zoomed .artboard img').first.wait_for()
   if i==0:await shot('图片放大')
   await download(L('#modal [data-cmd=download]'),x.name,x.read_bytes());await click(L('#modal [data-cmd=close]').first)
  await show(0)
  await ev('async()=>{await manage()}');await L('.botlist').wait_for();await click(L('[data-cmd=unselect]'));await click(L('[data-cmd=apply]'));await p.wait_for_function("()=>!activeFetch&&!bots.length&&!modal")
  ok('撤权限时目录和下载入口清空',not await L('#feed .deliver').count()and await ev('()=>!directoryViews.size'))
 ok('无脚本异常、外联、客户文件或代发',not errs and not offsite and not set(wire)&{'send','new','deliverReply','command','openUpload'})
 results={'tests':tests,'before':old,'role':sys.argv[4],'view':tag,'engine':'WebKit' if '--webkit'in sys.argv else 'Chrome','viewport':p.viewport_size,'app':json.loads((source/'release.json').read_text())['version'],'synthetic':True,'service':{f.name:hashlib.sha256(f.read_bytes()).hexdigest()for f in [source/'web/app.js',source/'lib/files.cjs']}}
 (out/(tag+'.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2))
 print(len(tests),'checks')
 return tests
