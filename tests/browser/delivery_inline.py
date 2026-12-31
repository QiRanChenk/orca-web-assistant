"""Read-only browser probes through a synthetic Orca runtime. No customer files or real account."""
import time,sys,uuid,struct,zlib,hashlib,json
from pathlib import Path
from scenes import World
def alpha(w,h,dark=False):
 def chunk(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b))
 def row(n):
  col=(29,100,130,255)if not dark else(111,78,159,255)
  return b'\0'+b''.join(bytes(col if 16<x<w-16 and 12<n<h-12 and (x+n)%38<27 else (45,154,133,0))for x in range(w))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',w,h,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(row(y)for y in range(h))))+chunk(b'IEND',b'')
def fixture(home):
 w=World(home)
 def group(k):
  turn=dict(kind='turn',turnItemId=str(uuid.uuid4()))
  def push(body):
   w.add(k,body);w.rows[k][-1]['turnScope']=turn;w.save()
  def tool(cmd,head):
   push(dict(kind='tool-call',name='Bash',state='completed',callId=str(uuid.uuid4()),input=dict(command=cmd),output=dict(head=head,byteLength=len(head.encode()),truncated=False)))
  def say(text):
   push(dict(kind='message',role='assistant',state='completed',blocks=[dict(type='text',text=text)],completedAt=int(time.time()*1000)))
  return push,tool,say
 root=home/'Documents/合成项目/会议素材';D=root/'单行稿'
 push,tool,say=group('0-0')
 prev=w.put(root/'双行稿/第一版-试排.html',b'<h1>EARLY-VERSION</h1>')
 tool('cd '+str(root)+' && out='+D.name+'; mkdir -p "$out"','ok')
 q=w.put(D/'三种对照.png',alpha(390,216))
 names=['标准版-试排.html',prev.name,'第二版-试排.html']
 docs=[]
 for i,name in enumerate(names):
  w.put(D/f'images/图{i}.png',alpha(140+i*10,68,bool(i%2)))
  docs.append(w.put(D/name,f'''<!DOCTYPE html><html><head><meta charset="utf-8"><style>.proof{{color:rgb(31,99,122);font-size:21px}}</style></head><body><p class="proof">合成排版 {i+1}</p><img src="images/图{i}.png"><img src="https://blocked.invalid/remote.png"><script>top.labBad=1</script></body></html>'''))
 push(dict(kind='tool-call',name='Read',state='completed',input=dict(file_path=str(q)),callId=str(uuid.uuid4()),output=dict(head='',truncated=False)))
 head='校对结束\n'+'\n'.join(p.name for p in [docs[1],docs[2],q,*docs[:1]])+'\nimages\n'
 tool(f'cd {root}; echo 核对\nls {D.name}',head)
 push(dict(kind='bot-item-note',by='bot',entries=[dict(uid=w.book,number=162,event='commented',text='交付三种排版',images=[dict(name=q.name,path=str(home/'managed'/q.name),bytes=q.stat().st_size)])]))
 push(dict(kind='bot-item-note',by='bot',entries=[dict(uid=w.book,number=162,event='commented',text='选一版',question=dict(id='decision'))]))
 say(f'''调整后的单行排版已完成，双行版本另存。\n\n**文件都在这个文件夹：** `{D}/`\n\n- 对比图（可直接查看）：`{q}`\n- 标准字体版：`{docs[0]}`\n- 第一版：`{docs[1]}`\n- 第二版：`{docs[2]}`\n\nHTML 与旁边的 `images` 目录配套。''')
 push,tool,say=group('0-1')
 project=home/'Documents/合成插画/折页';A=project/'final';B=project/'work'
 cmd=f"""cd {B}; V=mock
for i,(key,label) in enumerate({{'D':'图形甲','F':'图形乙'}}.items()):
    img.save(f'../final/{{key}}-{{label}}-透明底-调整.png',dpi=(300,300)); print(key,meta,flags,img.size)"""
 tool(cmd,'校验中\nD (1024, 1536, 3) [255.   0. 255.] (318, 142)\nF (1024, 1536, 3) [255.   0. 255.] (241, 163)\n')
 # A superseded process image is deliberately different from both delivered PNGs.
 work=w.put(B/'记录.png',alpha(112,88));k='0-1';w.look(k,work,work.read_bytes());w.rows[k][-1]['turnScope']=w.rows[k][-2]['turnScope'];w.save()
 time.sleep(.035);w.put(work,alpha(101,60))
 p1=w.put(A/'D-图形甲-透明底-调整.png',alpha(318,142))
 p2=w.put(A/'F-图形乙-透明底-调整.png',alpha(241,163,True))
 say(f'''修订已完成。两幅都是透明底 PNG，可以直接放入折页：\n\n- **2 图形甲**：`{p1}`\n- **3 图形乙**：`{p2}`\n\n**排版时注意**\n\n- **大小**：保留原图比例。''')
 return w,[[q,*docs],[p1,p2]]
async def probe(p,home,tag,tests,shot,wire,ok,errs,offsite,out,source):
 ev=p.evaluate;L=p.locator;before='--before-inline'in sys.argv
 w,g=fixture(home);suspect=[];results=[];phone=tag=='手机'
 async def spy(r):
  if r.url.endswith('/api')and'json'in(r.headers.get('content-type')or''):
   try:
    t=await r.text()
    if str(home)in t or '/Documents/合成'in t or 'img.save('in t or 'managed/'in t:suspect.append(1)
   except Exception:pass
 p.on('response',spy)
 async def show(k):
  await ev("c=>{const x=bots.find(v=>v.name==='设计助手');navigate(x,x.chats[c].key)}",k)
  await p.wait_for_function("k=>!activeFetch&&thread&&thread.entries.some(e=>e.text.includes(k))",arg=['标准字体版','放入折页'][k])
  a=L('#feed .message-body',has_text=['标准字体版','放入折页'][k]).first
  await a.wait_for();await p.wait_for_timeout(400)
  await a.evaluate("el=>{el.scrollIntoView({block:'start'})}")
  return a
 async def fetch(loc,name,data):
  async with p.expect_download(timeout=12000)as saved:await loc.click()
  item=await saved.value
  ok('下载名称和字节一致 '+name,item.suggested_filename==name and (await item.path()).read_bytes()==data)
 for k,paths in enumerate(g):
  first=await show(k)
  t=await first.inner_text()
  ok('合成原记录：完整绝对路径未泄露',str(home) not in t and '/Documents/'not in t)
  ok('窄屏无横向溢出',await ev("()=>document.documentElement.scrollWidth<=innerWidth&&$('feed').scrollWidth<=$('feed').clientWidth+1"))
  count=await first.locator('.deliver:not(.off):not(.folder)').count()
  if k==1:ok('上方过程副本仍独立',await ev("()=>thread.entries.some(e=>e.scene&&e.files.some(f=>f.copy))"))
  if before:
   ok('实装旧版同结构只剩灰色脱敏路径',not count and all('…/'+x.name in t for x in paths))
   await shot('图'+str(k+1)+'-修前')
   results.append(dict(available=0,masked=len(paths)));continue
  ok('原消息逐件交付，明确的目录可展开',count==len(paths)and await first.locator('.explorer').count()==int(k==0) and all(('…/'+x.name)not in t for x in paths))
  await first.locator('.inline-delivery-thumb img').first.wait_for()
  await p.wait_for_timeout(200);await shot('图'+str(k+1)+'-修后')
  for n,x in enumerate(paths):
   q=first.locator('.deliver',has_text=x.name)
   data=x.read_bytes()
   ok('每件只在原处显示一次 '+x.name,await q.count()==1 and await q.locator('[data-cmd=download]').count()==1)
   await q.scroll_into_view_if_needed()
   if x.suffix=='.png':
    thumb=q.locator('.inline-delivery-thumb');await thumb.locator('img').wait_for(timeout=8500)
    ok('原图缩略就绪',await thumb.locator('img').evaluate('x=>x.complete&&x.naturalWidth>0'))
    if phone:await thumb.tap()
    else:await thumb.click()
    await L('.artboard img').wait_for()
    await p.wait_for_function("()=>document.querySelector('.artboard img')?.naturalWidth>0")
    actual=await ev("""()=>{const i=document.querySelector('.artboard img'), c=document.createElement('canvas'),x=c.getContext('2d');x.drawImage(i,0,0);return [i.naturalWidth,i.naturalHeight,x.getImageData(0,0,1,1).data[3],x.getImageData(29,20,1,1).data[3]]}""")
    ok('放大使用正确原图，透明区和实色区分明',actual==[*struct.unpack('>2I',data[16:24]),0,255])
    await L('#modal [data-cmd=zoom]').first.click();await p.wait_for_function("()=>!!document.querySelector('.zoomed .artboard img')")
    if n==0:await shot('图'+str(k+1)+'-放大')
   else:
    await q.locator('[data-cmd=preview]').click();await p.wait_for_function("()=>modal?.shown",timeout=17000)
    m=await ev("""()=>{const e=document.querySelector('.page-sheet iframe'),d=e.contentDocument;return [d.querySelector('.proof').innerText,d.defaultView.getComputedStyle(d.querySelector('.proof')).color,d.images[0].naturalWidth,!!d.querySelector('script'),!!window.labBad,e.getAttribute('sandbox'),d.body.innerHTML.includes('blocked.invalid')]}""")
    ok('隔离预览使用当前版本配图和原样式，拦截页面脚本及外链',m[:5]==['合成排版 '+str(n),'rgb(31, 99, 122)',140+(n-1)*10,False,False]and m[5]is not None and 'allow-scripts'not in m[5]and not m[6])
    if n==1:await shot('图1-隔离网页')
   await fetch(L('#modal [data-cmd=download]'),x.name,data)
   await L('#modal [data-cmd=close]').first.click()
   results.append(dict(index=[k+1,n+1],preview=True,download=True,sha256=hashlib.sha256(data).hexdigest()))
 if not before:
  again=await show(0);ok('回看历史绑定不变',await again.locator('.deliver:not(.off):not(.folder)').count()==4)
  # Tool metadata disappears, the explicit assistant message remains authoritative.
  for i in w.rows['0-0']:
   if i['body'].get('name')=='Bash':i['body']['output']['truncated']=True
  w.save();await ev("()=>sync(false,false)")
  await p.wait_for_function("()=>!activeFetch")
  ok('不依赖工具记录重开交付',await again.locator('[data-cmd=download]').count()==4)
  w.rows['0-0'][-1]['body']['blocks'][0]['text']='已撤回交付。'
  w.save();await ev("()=>sync(false,false)")
  await p.wait_for_function("()=>!activeFetch&&!document.querySelector('#feed [data-cmd=download]')")
  ok('移除原消息路径后清除原卡',not await again.locator('[data-cmd=download]').count())
 ok('无意外请求、私有路径、脚本错误和真实投递',not errs and not offsite and not suspect and not set(wire)&{'send','deliverReply','command','openUpload','new'})
 view=await ev("()=>[innerWidth,innerHeight,devicePixelRatio,document.documentElement.dataset.scheme]")
 (out/(tag+'.json')).write_text(json.dumps(dict(before=before,tests=tests,results=results,viewport=view,synthetic=True,offsite=offsite,errors=errs),ensure_ascii=False,indent=2))
 print('passed',len(tests),view);return tests
