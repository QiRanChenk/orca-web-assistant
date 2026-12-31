"""Run the unchanged isolated app harness with this second scenario. All pixels and logs are synthetic."""
from pathlib import Path
import sys,base64,hashlib,os,time,runpy,json,struct,zlib
suite=Path(__file__).resolve().parent
sys.path.insert(0,str(suite))
import scenes as spec
from scenes import World,png,sha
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
async def integrated(p,home,tag,tests,shot,wire,ok,errs,offsite,out,source):
 assert str(home).startswith('/private/tmp/och126-test-') and (home/'LAB').is_file()
 w=World(home);D=w.dir;k='0-0';ev=p.evaluate;L=p.locator;phone=tag=='手机'
 # Four different instants. The second image must come from the original,
 # although the provider's lower-quality preview of that one differs too.
 texts=['横图还在画，先看 A 款','A 款干净','第 4 张最合适','效果出来了']
 w.say(k,'请核对四次预览。','user')
 jpeg=base64.b64decode(await ev("""()=>{const c=document.createElement('canvas');c.width=512;c.height=214;const g=c.getContext('2d');g.fillStyle='#504388';g.fillRect(0,0,c.width,c.height);g.fillStyle='#99dcdf';g.fillRect(36,60,410,92);return c.toDataURL('image/jpeg',.9).split(',')[1]}"""))
 wanted=[png((18,89,174),560,240,1),png((41,125,98),720,330,2),png((38,113,133),630,300,3),jpeg]
 widths=[560,720,630,512]
 # The first and third events refer to the same path; the last has a JPEG preview of a PNG.
 paths=[D/'步骤/排版.png',D/'步骤/四格.png',D/'步骤/排版.png',D/'步骤/定稿.png']
 later=png((119,130,41),400,165,4);placeholder=png((15,45,65),124,61)
 for i in range(4):
  w.put(paths[i],wanted[i] if i<3 else placeholder)
  w.say(k,texts[i]);w.look(k,paths[i],placeholder if i==1 else wanted[i],mime='image/jpeg' if i==3 else 'image/png')
  time.sleep(.022)
 w.put(paths[0],later);w.put(paths[-1],later)
 # A fixed-width original with seven distinct image contents in mixed paths.
 refs=[]
 for i in range(1,8):
  f=f'图 集/分组/标记 {i}.png'
  b=png((18+i*25,120,174-i*11),42+i*4,32,i%4+1)
  w.put(D/f,b)
  refs.append((f,b))
 w.put(D/'样式/main.css','@import "子/名片.css"; .card{width:620px;border-collapse:collapse}.chip{padding:7px 8px;border:0;color:#144a59;line-height:19px}.chip img{display:block;margin:1px auto 3px}')
 w.put(D/'样式/子/名片.css','body{background:#f7fafa;color:#17335a;font:14px/20px Arial,sans-serif;margin:0;padding:14px}h2{font-size:20px;margin:4px 0 11px}td{border:0;background:#f0f6f7;text-align:center}')
 names=[x[0].replace(' ','%20') if n%2==0 else './'+x[0]for n,x in enumerate(refs)]
 draft='<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="样式/main.css"><style>.stack{background:#e5f0f9} h2{letter-spacing:1px}</style></head><body><h2>原稿七图对照</h2><table cellpadding="0" cellspacing="0" class="card"><tr>'+''.join('<td class="chip'+(' stack' if i%2 else '')+'"><img src="'+name+'">No. '+str(i+1)+'</td>' for i,name in enumerate(names))+'</tr></table></body></html>'
 html=w.put(D/'原稿.html',draft);w.say(k,'[原稿](<'+str(html)+'>)')
 await ev("()=>{const b=bots.find(b=>b.name==='设计助手');navigate(b,b.chats[0].key)}")
 await p.wait_for_function("()=>thread&&thread.entries.length&&online&&!activeFetch")
 rows=await ev("()=>thread.entries.map(e=>({text:e.text,scene:!!e.scene,files:e.files.map(f=>({copy:!!f.copy,mime:f.mime,name:f.name}))}))")
 expected=['image/png']*3+['image/jpeg']
 assert len(rows)==10
 for i,t in enumerate(texts):
  a,b=rows[2*i+1:2*i+3]
  ok('第%d张紧随对应原文，无跨行错位'%(i+1),a['text']==t and not a['scene']and b['scene']and len(b['files'])==1)
  f=b['files'][0]
  ok('第%d张来源、格式及扩展名'%(i+1),f['copy']==(i!=1)and f['mime']==expected[i] and f['name'].endswith('.jpg' if i==3 else '.png'))
 P=L('#feed .picture')
 ok('历史行与图卡唯一',await P.count()==4 and await L('#feed .scene-note').count()==4 and await L('#feed .copy-note').count()==3)
 before=await ev("()=>thread.entries.map(e=>[e.key,...e.files.map(f=>f.id)])")
 shots=[]
 for i,bytes0 in enumerate(wanted):
  x=P.nth(i);await x.scroll_into_view_if_needed()
  await p.wait_for_function("(n)=>document.querySelectorAll('#feed .picture img')[n]?.naturalWidth>0",arg=i)
  photo=await x.locator('img').evaluate("""async img=>{await img.decode();const c=document.createElement('canvas');c.width=c.height=1;const g=c.getContext('2d');g.drawImage(img,2,2,1,1,0,0,1,1);return {rgb:Array.from(g.getImageData(0,0,1,1).data.slice(0,3)),w:img.naturalWidth}}""")
  color=[(18,89,174),(41,125,98),(38,113,133),(80,67,136)][i]
  ok('第%d张缩略图匹配，非改写后的新稿'%(i+1),all(abs(x-y)<=4 for x,y in zip(photo['rgb'],color)) and photo['w']==min(540,widths[i]))
  if i in (0,2):await shot('原位'+str(i+1))
  await x.click();await L('#modal .artboard img').wait_for()
  note=L('#modal .copy-note')
  ok('第%d张大图来源与下载名称'%(i+1),await note.count()==int(i!=1) and await L('#modal [data-cmd=download]').inner_text()==('下载原图'if i==1 else'下载副本'))
  await L('#modal .view-top [data-cmd=zoom]').click()
  await L('.gallery.zoomed img').first.wait_for()
  await p.wait_for_function("w=>document.querySelector('#modal .artboard img')?.naturalWidth===w",arg=widths[i])
  ok('第%d张原位点击和再次放大'%(i+1),await ev("()=>modal.zoom&&$('artboard').scrollWidth>$('artboard').clientWidth"))
  await shot('放大'+str(i+1))
  async with p.expect_download()as job:await L('#modal [data-cmd=download]').click()
  download=await job.value
  received=sha(Path(await download.path()).read_bytes())
  ok('第%d张下载逐字节匹配'%(i+1),received==sha(bytes0) and received!=sha(later) and download.suggested_filename==rows[i*2+2]['files'][0]['name'])
  shots.append(dict(index=i+1,source='original' if i==1 else 'historical',mime=expected[i],width=widths[i],hash=received,updatedHash=sha(later)))
  await L('#modal [data-cmd=close]').first.click()
 for _ in range(2):
  await ev("()=>sync(true,false)");await p.wait_for_function('()=>!activeFetch&&online')
 ok('重复同步行键与图片键均未变',await ev("()=>thread.entries.map(e=>[e.key,...e.files.map(f=>f.id)])")==before and await P.count()==4)
 await L('#feed .deliver',has_text='原稿.html').locator('[data-cmd=preview]').click()
 await p.wait_for_function('()=>modal?.shown',timeout=15000)
 await p.wait_for_timeout(200)
 ok('七件配套资源没有缺图或改写提示',await L('.page-note').inner_text()=='隔离预览，不运行脚本，也不连接外部网络。')
 checks=[]
 for width in ([390,320]if phone else [1280]):
  if width!=p.viewport_size['width']:await p.set_viewport_size({'width':width,'height':810});await p.wait_for_timeout(420)
  for theme in ['dark','light']:
   await p.emulate_media(color_scheme=theme)
   await p.wait_for_function("s=>document.documentElement.dataset.scheme===s",arg=theme)
   await p.wait_for_timeout(220)
   c=await ev("""()=>{const f=document.querySelector('.page-sheet iframe'),box=f.closest('.page-sheet'),d=f.contentDocument,win=d.defaultView,s=win.getComputedStyle(d.querySelector('td'));return {w:f.offsetWidth,h:f.offsetHeight,holder:f.parentNode.offsetWidth,room:box.clientWidth,fit:modal.fit,screen:document.documentElement.scrollWidth,tw:d.querySelector('table').offsetWidth,fs:s.fontSize,lh:s.lineHeight,border:s.borderTopWidth,images:[...d.images].map(i=>[i.src,i.naturalWidth]),sandbox:f.getAttribute('sandbox')}}""")
   images=c.pop('images')
   ok('%s %s 七图源字节、尺寸、顺序全部匹配'%(width,theme),len(images)==7 and all(url.startswith('data:image/png;base64,')and base64.b64decode(url.split(',')[1])==ref[1]and w1==42+i*4 for i,((url,w1),ref) in enumerate(zip(images,refs),1)))
   ok('%s %s 原稿表格样式独立，不受聊天样式覆盖'%(width,theme),c['tw']==620 and c['lh']=='19px' and c['border']=='0px' and c['fs']=='14px' and c['sandbox']=='allow-same-origin')
   ok('%s %s 适宽且无页面溢出'%(width,theme),c['holder']<=c['room']+1 and c['screen']<=width and (not phone or c['fit']<1))
   await shot('原稿-'+str(width)+'-'+theme)
   # Only this script's synthetic local HTML is opened independently.
   ctx=await p.context.browser.new_context(viewport={'width':c['w'],'height':c['h']},color_scheme='light',device_scale_factor=1)
   try:
    q=await ctx.new_page();await q.goto(html.as_uri());await q.evaluate('document.fonts.ready')
    clip={'x':0,'y':0,'width':648,'height':c['h']}
    original=await q.screenshot(clip=clip)
    if phone:
     text=await ev("()=>{const d=document.querySelector('.page-sheet iframe').contentDocument;return new XMLSerializer().serializeToString(d.doctype)+d.documentElement.outerHTML}")
     clone=await ctx.new_page();await clone.set_content(text);await clone.evaluate('document.fonts.ready')
     preview=await clone.screenshot(clip=clip)
    else:
     box=await L('.page-sheet iframe').bounding_box()
     preview=await p.screenshot(clip={**clip,'x':box['x'],'y':box['y']})
    refpix=px(original);got=px(preview)
    diff=sum(refpix[2][i:i+3]!=got[2][i:i+3]for i in range(0,len(refpix[2]),3))
    (out/(str(width)+'-'+theme+'-原稿.png')).write_bytes(original);(out/(str(width)+'-'+theme+'-同尺寸.png')).write_bytes(preview)
    checks.append(dict(width=width,theme=theme,differentPixels=diff,mode='iframe' if not phone else 'document at native size',**c))
    ok('%s %s 与独立原稿 RGB 精确匹配，差异 %s 像素'%(width,theme,diff),refpix[:2]==got[:2]and diff==0)
   finally:await ctx.close()
  if phone:
   z=L('[data-cmd=pageZoom]');await z.click()
   await p.wait_for_function("()=>modal.big&&document.querySelector('.page-sheet').scrollWidth>=620")
   await z.click();await p.wait_for_function("()=>!modal.big")
   ok('手机 %s 宽可切换原尺寸并恢复'%width)
 ok('无外部请求和脚本错误',not offsite and not errs)
 data=dict(通过=len(tests),项目=tests,历史=shots,原稿=checks,外联=len(offsite),错误=len(errs),合成数据=True)
 (out/(tag+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2))
 print(tag,len(tests),'checks, 4 history exact, 7 html exact')
spec.check_scenes=integrated
runpy.run_path(str(suite/'browser.py'),run_name='__main__')
