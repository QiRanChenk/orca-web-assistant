"""过程图片和网页隔离预览的界面实测。全部为合成图片、网页和会话记录。"""
import base64,hashlib,json,struct,time,uuid,zlib,asyncio,shutil,sys
from pathlib import Path
sha=lambda b:hashlib.sha256(b).hexdigest()
def png(rgb,w=640,h=360,mark=0):
 ch=lambda k,d:struct.pack('>I',len(d))+k+d+struct.pack('>I',zlib.crc32(k+d))
 rows=b''.join(b'\0'+b''.join(bytes((255,255,255))if mark and (x//40)%4==mark-1 and h//3<y<h*2//3 else bytes(rgb)for x in range(w))for y in range(h))
 return b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>2I5B',w,h,8,2,0,0,0))+ch(b'IDAT',zlib.compress(rows))+ch(b'IEND',b'')
class World:
 def __init__(s,home):s.h=home;s.rows={};s.n=0;s.dir=home/'Documents/签名项目/成品 稿';s.book=str(uuid.uuid4())
 def put(s,p,b):p=Path(p);p.parent.mkdir(mode=0o700,parents=True,exist_ok=True);p.write_bytes(b if isinstance(b,bytes)else b.encode());p.chmod(0o600);return p
 def save(s):t=s.h/'scenes.tmp';t.write_text(json.dumps(s.rows));t.replace(s.h/'scenes.json')
 def add(s,k,body,item=None):
  time.sleep(.012);s.n+=1;s.rows.setdefault(k,[]).append(dict(itemId=item or str(uuid.uuid4()),revision=1,sequence=s.n,observedAt=int(time.time()*1000),body=body));s.save()
 def say(s,k,t,role='assistant'):s.add(k,dict(kind='message',role=role,blocks=[dict(type='text',text=t)],**({'typedBy':{'own':True}}if role=='user'else{})))
 def look(s,k,p,data=None,mime='image/png'):
  call='toolu_lab%05d'%(s.n+1)
  if data is not None:
   f=s.h/'.claude/projects/-lab'/(s.book+'.jsonl');f.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
   with f.open('a')as o:o.write(json.dumps(dict(type='user',sessionId=s.book,message=dict(role='user',content=[dict(tool_use_id=call,type='tool_result',content=[dict(type='image',source=dict(type='base64',data=base64.b64encode(data).decode(),media_type=mime))])]),note='INTERNAL-LOG'),ensure_ascii=False,separators=(',',':'))+'\n')
   f.chmod(0o600)
  s.add(k,dict(kind='tool-call',name='Read',input=dict(file_path=str(p)),callId=call,state='completed',output=dict(head='INTERNAL-OUT')),'orca:claude-tool%3A'+s.book+'%3A'+call)
PAGE='''<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>签名</title>
<link rel="stylesheet" href="css/%E6%A0%B7%E5%BC%8F.css"><style>.co{color:#0b6b3a;font-weight:bold}a{color:#0b6b3a}@media print{.co{color:red}}</style></head>
<body style="margin:0;padding:18px;background:#ffffff"><table width="620" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px;line-height:18px;color:#333333">
<tr><td width="180" style="padding:0 0 10px 0"><img src="图片/标志 图.png" width="160" height="60" alt="标志" style="display:block;border:0"></td><td style="border-left:2px solid #c8102e;padding-left:14px"><b class="co">示例公司 Example Logistics</b><br>示例人 | Sea Freight Manager<br><a href="https://example.invalid/x" style="text-decoration:none">www.example.invalid</a></td></tr>
<tr><td colspan="2"><img src="./图片/横图.png" width="620" height="120" alt="横图"></td></tr>
<tr><td colspan="2" background="图片/底纹.png" style="padding:8px 0;font-size:12px"><span class="chip">Tel 0755-0000000</span> <span class="web">自带字体 Sample 123</span></td></tr>
<tr><td colspan="2" class="bg" height="40">样式表背景</td></tr></table></body></html>'''
EVIL='''<!doctype html><meta http-equiv="refresh" content="0;url=https://evil.invalid/refresh"><base target="_top"><link rel="preload" as="image" href="https://evil.invalid/pre"><link rel="stylesheet" href="https://evil.invalid/a.css"><link rel="dns-prefetch" href="//evil.invalid">
<style>@import "https://evil.invalid/i.css";@import url(//evil.invalid/j.css);@font-face{font-family:E;src:url(https://evil.invalid/f.woff2)}body{background:url(https://evil.invalid/bg.png);font-family:E}p{background:u\\72l(https://evil.invalid/esc.png)}i{background-image:image-set("https://evil.invalid/s.png" 1x)}</style>
<body onload="top.hacked=1"><script>top.hacked=1;fetch('/api')</script><p>可见正文</p><i>x</i><img src="https://evil.invalid/p.gif" onerror="top.hacked=1"><img srcset="https://evil.invalid/q.gif 1x"><img src="javascript:top.hacked=1"><img src="/api"><img src="../../../秘密/外部.png"><img src="图片/链接.png"><img src="图片/没有.png"><img src="图片/密码截图.png">
<iframe src="/"></iframe><object data="/api"></object><embed src="/api"><video src="/api" poster="https://evil.invalid/v.png"></video><form action="/api" method="post"><button id="go">提交</button></form><a id="lnk" href="https://evil.invalid/go" target="_top">外链</a><a href="javascript:top.hacked=1">脚本链接</a>
<svg width="20" height="20"><image href="https://evil.invalid/svg.png" width="9" height="9"/><use href="https://evil.invalid/u.svg#a"/><script>top.hacked=1</script><style>rect{fill:url(https://evil.invalid/x.svg#p)}</style><rect width="9" height="9"/><foreignObject><img src="https://evil.invalid/fo.png"></foreignObject></svg><img src="图片/坏.svg"></body>'''
async def check_scenes(p,home,tag,tests,shot,wire,ok,errs,offsite,out,source):
 ev=p.evaluate;L=p.locator;phone=tag=='手机';new=(source/'lib/pages.cjs').exists();shapes=(source/'lib/scenes.cjs').exists();w=World(home);D=w.dir;K='0-0'
 idle=lambda:p.wait_for_function('()=>session&&online&&!activeFetch')
 bodies=[]
 async def spy(r):
  if r.url.endswith('/api')and'json'in(r.headers.get('content-type')or''):
   try:bodies.append(await r.text())
   except Exception:pass
 p.on('response',spy)
 go=lambda b,c=0:ev("([b,c])=>{const x=bots.find(v=>v.name===b);navigate(x,x.chats[c].key)}",[b,c])
 red,green,blue=png((190,40,40),mark=1),png((40,140,70),mark=2),png((40,80,180),mark=3)
 shotfile=D/'过程/横图.png';w.put(shotfile,red);w.say(K,'出一版签名','user');w.say(K,'横图还在画，先看 A 款。');w.look(K,shotfile,red);time.sleep(.02)
 w.say(K,'A 款干净，再看横图。');w.put(shotfile,green);time.sleep(.02);w.look(K,shotfile,green);multi=[w.put(D/f'过程/对照{n}.png',png((60*n,90,150),mark=n))for n in(1,2,3)];time.sleep(.02)
 for m in multi:w.look(K,m,m.read_bytes())
 w.say(K,'效果出来了。');time.sleep(.02);w.put(shotfile,blue)
 # 网页稿件与配套资源
 w.put(D/'图片/标志 图.png',png((11,107,58),160,60,1));w.put(D/'图片/横图.png',png((200,16,46),620,120,2));w.put(D/'图片/底纹.png',png((225,238,230),24,24));w.put(D/'图片/css底.png',png((235,225,180),30,40))
 w.put(D/'css/样式.css','@charset "utf-8";@import "子 目录/补充.css";@font-face{font-family:"自带";src:url("../字体/样例.ttf")}.bg{background:#eee url(../图片/css底.png) repeat-x;padding-left:9px}.web{font-family:"自带",serif}');w.put(D/'css/子 目录/补充.css','.chip{display:inline-block;padding:2px 10px;border-radius:9px;color:#fff;background:#c8102e}')
 fonts=Path('/System/Library/Fonts/Supplemental/Courier New Bold.ttf');w.put(D/'字体/样例.ttf',fonts.read_bytes())
 w.put(D/'B 款.html',PAGE);w.put(D/'恶意.html',EVIL);w.put(home/'Documents/秘密/外部.png',red);w.put(D/'图片/密码截图.png',red);w.put(D/'图片/坏.svg','<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>top.hacked=1</script><image href="https://evil.invalid/in.png" width="9" height="9"/></svg>');(D/'图片/链接.png').symlink_to(home/'Documents/秘密/外部.png')
 time.sleep(.03);w.say(K,f'成品 [B 款](<{D}/B 款.html>) 和 [测试页](<{D}/恶意.html>)')
 w.say('0-1','旧会话');w.look('0-1','/private/tmp/临时图.png',blue);w.say('1-0','另一位助手');w.look('1-0','/private/tmp/乙.png',green)
 name=await ev("()=>bots.map(b=>b.name)");A,B='设计助手','文案助手';assert set(name)=={A,B}
 await ev("()=>{window.toastOff=1}")
 async def feed():await p.wait_for_function("()=>thread&&thread.entries.length");await idle()
 await go(A);await feed()
 names=['横图还在画','A 款干净','效果出来']
 if not new:
  await ev("()=>{$('feed').scrollTop=0}");await p.wait_for_timeout(500);await shot('旧-过程');ok('旧版没有任何过程图片',await L('#feed .picture').count()==0)
  await L('#feed .deliver',has_text='B 款.html').locator('[data-cmd=preview]').click();await p.wait_for_timeout(700);await shot('旧-网页预览');return tests
 async def seen(sel,n):
  for i in range(n):await L(sel).nth(i).scroll_into_view_if_needed();await p.wait_for_function("([s,i])=>{const m=document.querySelectorAll(s)[i]?.querySelector('img');return m&&m.complete&&m.naturalWidth}",arg=[sel,i])
 async def color(sel,i):return await ev("""async([s,i])=>{const m=document.querySelectorAll(s)[i].querySelector('img');await m.decode();const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(m,m.naturalWidth-2,2,1,1,0,0,1,1);return [...x.getImageData(0,0,1,1).data].slice(0,3)}""",[sel,i])
 near=lambda a,b:all(abs(x-y)<6 for x,y in zip(a,b))
 P='#feed .picture'
 async def section_163():
  order=await ev("()=>thread.entries.map(e=>e.scene?'图'+e.files.length:e.text.slice(0,5))");ok('过程图在原文字之间，多图同组有序',order[1:7]==['横图还在画','图1','A 款干净','图4','效果出来了',order[6]])
  await seen(P,5);ok('同一位置改写后仍显示当时版本',near(await color(P,0),(190,40,40))and near(await color(P,1),(40,140,70)));ok('只有副本时标明',await L('#feed .scene-note').count()==2 and '当时的预览副本'in await L('#feed .art').nth(0).inner_text()and'副本'not in await L('#feed .art').nth(2).inner_text())
  await L(P).nth(0).scroll_into_view_if_needed();await shot('过程图')
  n=wire.count('chatFile');top=await ev("()=>$('feed').scrollTop")
  for _ in range(3):await ev("()=>sync(true,false)");await idle()
  ok('刷新不重复下载、不跳动',wire.count('chatFile')==n and abs(await ev("()=>$('feed').scrollTop")-top)<=1)
  await go(B);await feed();await seen(P,1);n=wire.count('chatFile');await go(A);await feed();await seen(P,5);ok('切换会话后复用缩略图',wire.count('chatFile')==n)
  await L(P).nth(1).click();await L('.artboard img').wait_for();ok('放大看完整图',await ev("()=>document.querySelector('.artboard img').naturalWidth")==640);ok('大图标明副本并可切换多图',await L('#modal [data-cmd=download]').inner_text()=='下载副本'and await L('.thumbs button').count()==4);await shot('过程图-放大')
  async with p.expect_download()as d:await L('#modal [data-cmd=download]').click()
  d=await d.value;ok('下载副本与当时图片逐字节一致',sha(Path(await d.path()).read_bytes())==sha(green)and d.suggested_filename=='横图.png')
  await L('#modal [data-cmd=next]').click();await p.wait_for_function("()=>modal?.i===1");ok('原图标为下载原图',await L('#modal [data-cmd=download]').inner_text()=='下载原图')
  async with p.expect_download()as d:await L('#modal [data-cmd=download]').click()
  d=await d.value;ok('下载原图逐字节一致',sha(Path(await d.path()).read_bytes())==sha(multi[0].read_bytes()));await L('#modal [data-cmd=close]').first.click()
  # 中途出现：正在上方阅读时新增图片，不得移动正在看的内容
  await L(P).nth(0).scroll_into_view_if_needed();top=await ev("()=>$('feed').scrollTop");w.say(K,'继续检查。');w.look(K,'/private/tmp/新截图.png',blue);w.look(K,'/private/tmp/没有副本.png');await ev("()=>sync(false,false)");await idle()
  ok('中途新增图片不跳动',abs(await ev("()=>$('feed').scrollTop")-top)<=1);await seen(P,6);ok('新图随刷新出现',near(await color(P,5),(40,80,180)));t=await L('#feed').inner_text();ok('缺少副本时说明原因','没有保存当时的副本'in t and'没有副本.png'in t);await L('#feed .missing').last.scroll_into_view_if_needed();await shot('缺少副本')
  # 失败可重试
  key=await ev("()=>{const f=thread.entries.find(e=>e.scene).files[0].id;release(f);return f}")
  async def broken(route):
   if route.request.post_data_json.get('file')==key:await route.abort()
   else:await route.fallback()
  await p.route('**/api',broken);await ev("()=>{drawn='';paint();hydrate()}");await L(P).nth(0).scroll_into_view_if_needed();await L('#feed .picture',has_text='点此重试').first.wait_for();await p.unroute('**/api',broken);await L('#feed .picture',has_text='点此重试').first.click();await L('.artboard img').wait_for();await L('#modal [data-cmd=close]').first.click();await seen(P,1);ok('读取失败可重试')
  await go(A,1);await feed();await seen(P,1);ok('旧会话可用',near(await color(P,0),(40,80,180)))
  # 历史翻页
  await go(A);await feed()
 async def section_164():
  card=L('#feed .deliver',has_text='B 款.html');await card.scroll_into_view_if_needed();await card.locator('[data-cmd=preview]').click();await p.wait_for_function("()=>modal?.shown",timeout=20000);await p.wait_for_timeout(150);await shot('网页预览')
  note=await L('.page-note').inner_text();ok('提示已更新',note=='隔离预览，不运行脚本，也不连接外部网络。');m=await ev("""()=>{const f=document.querySelector('.page-sheet iframe'),d=f.contentDocument,t=d.querySelector('table'),c=d.defaultView.getComputedStyle(d.querySelector('td'));return {w:f.offsetWidth,h:f.offsetHeight,table:t.offsetWidth,mode:d.compatMode,border:c.borderTopWidth,line:c.lineHeight,imgs:[...d.images].map(i=>i.naturalWidth),bg:d.defaultView.getComputedStyle(d.querySelector('.bg')).backgroundImage.slice(0,20),chip:d.defaultView.getComputedStyle(d.querySelector('.chip')).backgroundColor,font:[...d.fonts].map(x=>x.status),sandbox:f.getAttribute('sandbox'),room:f.closest('.page-sheet').clientWidth,holder:f.parentNode.offsetWidth,over:document.documentElement.scrollWidth<=innerWidth}}""")
  ok('固定宽度、图片、背景、样式表、导入样式和字体都生效',m['table']==620 and m['imgs']==[160,620] and m['bg'].startswith('url("data:image')and m['chip']=='rgb(200, 16, 46)'and m['font']==['loaded'])
  ok('没有外加表格线和行距',m['border']=='0px'and m['line']=='18px');ok('沙箱不含脚本权限',m['sandbox']=='allow-same-origin');ok('适宽显示全稿且不撑破页面',m['holder']<=m['room']+1 and m['over'])
  # 与独立打开的原稿逐像素对照
  other=await p.context.browser.new_context(viewport=dict(width=m['w'],height=m['h']),device_scale_factor=1);q=await other.new_page();await q.goto((D/'B 款.html').as_uri());await q.evaluate('document.fonts.ready');plain=await q.screenshot(clip=dict(x=0,y=0,width=660,height=m['h']));await ev("()=>0")
  if phone or '--webkit'in sys.argv:
   # 手机端实际画面经过缩放，取预览文档的内容按原尺寸重排后比对。
   html=await ev("()=>{const d=document.querySelector('.page-sheet iframe').contentDocument;return new XMLSerializer().serializeToString(d.doctype)+d.documentElement.outerHTML}")
   r=await other.new_page();await r.set_content(html);await r.evaluate('document.fonts.ready');mine=await r.screenshot(clip=dict(x=0,y=0,width=660,height=m['h']))
  else:
   # 桌面端直接截取正在显示的预览框。
   box=await L('.page-sheet iframe').bounding_box();mine=await p.screenshot(clip=dict(x=box['x'],y=box['y'],width=660,height=m['h']))
  A1,B1=plain,mine;(out/(tag+'-原稿独立打开.png')).write_bytes(A1);(out/(tag+'-预览内容同尺寸.png')).write_bytes(B1);await other.close()
  def px(b):
   i=8;z=b'';wd=0
   while i<len(b):
    n,=struct.unpack('>I',b[i:i+4]);k=b[i+4:i+8]
    if k==b'IHDR':wd,ht,_,ct=struct.unpack('>2I2B',b[i+8:i+18])
    if k==b'IDAT':z+=b[i+8:i+8+n]
    i+=12+n
   c={2:3,6:4}[ct];raw=zlib.decompress(z);s=wd*c;prev=bytearray(s);o=[]
   for y in range(ht):
    f=raw[y*(s+1)];l=bytearray(raw[y*(s+1)+1:(y+1)*(s+1)])
    for x in range(s):
     a=l[x-c]if x>=c else 0;u=prev[x];d=prev[x-c]if x>=c else 0
     if f==1:l[x]=(l[x]+a)&255
     elif f==2:l[x]=(l[x]+u)&255
     elif f==3:l[x]=(l[x]+(a+u)//2)&255
     elif f==4:
      e=a+u-d;pa,pb,pc=abs(e-a),abs(e-u),abs(e-d);l[x]=(l[x]+(a if pa<=pb and pa<=pc else u if pb<=pc else d))&255
    o.append(bytes(v for x in range(0,s,c)for v in l[x:x+3]));prev=l
   return wd,ht,b''.join(o)
  a,b=px(A1),px(B1);bad=sum(1 for i in range(0,len(a[2]),3)if sum(abs(a[2][i+k]-b[2][i+k])for k in range(3))>24);ok('与独立原稿逐像素一致',a[:2]==b[:2]and bad==0);(out/(tag+'-像素对照.json')).write_text(json.dumps(dict(宽=a[0],高=a[1],不同像素=bad),ensure_ascii=False))
  if phone:
   z=L('[data-cmd=pageZoom]');ok('窄屏提供原尺寸',await z.inner_text()=='原尺寸'and m['holder']<m['table']);await z.click();await p.wait_for_function("()=>document.querySelector('.page-sheet').scrollWidth>=620");await shot('网页预览-原尺寸');await z.click();await p.wait_for_function("()=>document.querySelector('.page-sheet').scrollWidth<=document.querySelector('.page-sheet').clientWidth+1")
  before=await ev("()=>document.querySelector('.page-sheet iframe').contentDocument.defaultView.getComputedStyle(document.querySelector('.page-sheet iframe').contentDocument.body).backgroundColor");chat=await ev("()=>[getComputedStyle(document.body).fontFamily,getComputedStyle(document.querySelector('.modal-head h2')).color]")
  await p.emulate_media(color_scheme='light');await p.wait_for_timeout(200);await shot('网页预览-浅色');ok('明暗主题不改网页配色',before=='rgb(255, 255, 255)'==await ev("()=>document.querySelector('.page-sheet iframe').contentDocument.defaultView.getComputedStyle(document.querySelector('.page-sheet iframe').contentDocument.body).backgroundColor"));ok('网页样式不影响聊天',(await ev("()=>getComputedStyle(document.body).fontFamily"))==chat[0]);await p.emulate_media(color_scheme='dark')
  async with p.expect_download()as d:await L('#modal [data-cmd=download]').click()
  d=await d.value;ok('下载仍是原件',sha(Path(await d.path()).read_bytes())==sha((D/'B 款.html').read_bytes())and d.suggested_filename=='B 款.html');ok('保留引用',await L('#modal [data-cmd=quoteFile]').count()==1);await L('#modal [data-cmd=close]').first.click()
  # 恶意样例
  url=p.url;n=len(offsite);calls=len(wire);await L('#feed .deliver',has_text='恶意.html').locator('[data-cmd=preview]').click();await p.wait_for_function("()=>modal?.shown",timeout=20000);await p.wait_for_timeout(1200);await shot('网页预览-拦截');note=await L('.page-note').inner_text()
  s=await ev("()=>{const d=document.querySelector('.page-sheet iframe').contentDocument;return {t:d.body.innerText,bad:d.querySelectorAll('script,iframe,object,embed,video,link,base,meta[http-equiv=refresh],[onload],[onerror],[action],[target]').length,html:d.documentElement.outerHTML}}")
  ok('脚本、表单、跳转和嵌入均移除',s['bad']==0 and'可见正文'in s['t']and not await ev("()=>'hacked'in window"));ok('外部请求为零',len(offsite)==n and'evil.invalid/p.gif'not in s['html']);ok('越界、快捷方式、敏感和缺失资源不载入并说明',all(x in note for x in['网上资源未载入','配套资源未显示'])and str(home)not in note and'密码截图'not in note)
  await ev("()=>{const d=document.querySelector('.page-sheet iframe').contentDocument;d.getElementById('lnk').click();d.getElementById('go').click()}");await p.wait_for_timeout(400);ok('点击链接和按钮不跳转',p.url==url and len(offsite)==n and set(wire[calls:])<={'chatFile','chat','snapshot','hello','tuning','item'});await L('#modal [data-cmd=close]').first.click()
 await section_163();await section_164()
 text='\n'.join(bodies);ok('接口数据不含路径、内部日志和调用号',not any(x in text for x in[str(home),'INTERNAL','toolu_','.jsonl','Documents',w.book]))
 # 撤权：移除全部助手后画面清空
 await ev("async()=>{await manage()}");await L('.botlist').wait_for();await L('[data-cmd=unselect]').click();await L('[data-cmd=apply]').click();await p.wait_for_function("()=>session&&!bots.length&&!activeFetch&&!modal");ok('撤权后图片缓存清空',await ev("()=>objects.size===0&&!document.querySelector('.picture')"))
 ok('无页面错误和外部请求',not errs and not offsite);(out/(tag+'.json')).write_text(json.dumps(dict(引擎='WebKit'if'--webkit'in sys.argv else'Chrome',通过=len(tests),项目=tests),ensure_ascii=False,indent=1));print(tag,len(tests),'passed',flush=True);return tests
