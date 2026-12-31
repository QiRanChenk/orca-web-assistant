"""Browser, HTTP, file store, LocalOrca and native path parser are real. The IdP, runtime and receiving Bot are isolated fixtures."""
from loop import *
from backend import clone,NODE
import io,zipfile
WK='--webkit' in sys.argv
TARGET=Path(sys.argv[1]).resolve();LOCAL=sys.argv[4]=='menu'
assert sys.argv[4] in ('menu','connector')
OUT=Path(sys.argv[2]);OUT.mkdir(mode=0o700,parents=True,exist_ok=True)
MB=1048576
@contextlib.asynccontextmanager
async def none(*a):yield None
async def run(phone):
 tag='手机' if phone else '桌面';vp={'width':390,'height':844} if phone else {'width':1280,'height':860}
 if phone and '--narrow-dpr' in sys.argv:vp={'width':363,'height':704}
 tests=[];evs=[];wire=[];offsite=[];errs=[];maxpost=0;scenario={};sends=[]
 def ok(t,v=True):assert v,t;tests.append(t)
 auto='--auto-refs' in sys.argv;keep=auto or '--keep-home' in sys.argv
 with (contextlib.nullcontext(tempfile.mkdtemp(dir='/private/tmp',prefix='och126-test-')) if keep else tempfile.TemporaryDirectory(dir='/private/tmp',prefix='och126-test-'))as root:
  if keep:(OUT/'isolated-home.txt').write_text(str(root)+'\n')
  home=Path(root);lab=setup(home)
  if '--office-reply' in sys.argv:
   from office_reply import fixture
   fixture(home)
  if phone and ('--narrow' in sys.argv or '--office-reply'in sys.argv):vp={'width':363,'height':704}
  if '--scenes' in sys.argv:(home/'scenes.json').write_text('{}')
  proc=await asyncio.create_subprocess_exec(NODE,str(HERE/'runtime.cjs'),str(clone(TARGET,home)),sys.argv[4],*(['--reply','--office-reply'] if '--office-reply' in sys.argv else ['--reply','--review'] if '--review' in sys.argv else ['--reply'] if '--reply' in sys.argv else []),*(['--refs'] if '--refs' in sys.argv or auto else []),*(['--sequence','--office-chat']if '--office-chat'in sys.argv else ['--sequence']if '--sequence'in sys.argv else []),*(['--scenes']if '--scenes'in sys.argv else []),cwd=home,env={'HOME':str(home),'PATH':'/usr/bin:/bin'},stdout=asyncio.subprocess.DEVNULL)
  try:
   async with asyncio.timeout(10):
    while not ((home/'port').exists() if LOCAL else lab.socket.exists()):
     if proc.returncode!=None:raise RuntimeError
     await asyncio.sleep(.05)
   base='http://127.0.0.1:'+(home/'port').read_text()if LOCAL else ORIGIN
   async with (none if LOCAL else loopback)(lab),(none if LOCAL else localproxy)(lab)as proxy,async_playwright()as pw:
    if WK:
     assert phone
     b=await pw.webkit.launch(headless=True,**({} if LOCAL else {'proxy':{'server':proxy}}),env={'HOME':str(home),'PATH':'/usr/bin:/bin','TMPDIR':str(home)})
    else:b=await pw.chromium.launch(executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless=True,env={'HOME':str(home),'PATH':'/usr/bin:/bin','TMPDIR':str(home)},**({} if LOCAL else {'proxy':{'server':proxy}}),args=['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--ignore-certificate-errors-spki-list='+lab.pin,'--disable-background-networking','--disable-sync','--disable-webgl','--disable-quic','--disable-component-update','--use-mock-keychain','--password-store=basic','--disable-extensions','--renderer-process-limit=2',*(['--enable-unsafe-swiftshader'] if ('--office-reply'in sys.argv or '--office-chat'in sys.argv) and '--nogl'not in sys.argv else [])])
    try:
     ctx=await b.new_context(ignore_https_errors=bool(WK and not LOCAL),viewport=vp,is_mobile=phone,has_touch=phone,device_scale_factor=1224/363 if phone and ('--narrow-dpr' in sys.argv or '--refs' in sys.argv and not WK and not LOCAL) else 1,service_workers='block',accept_downloads=True)
     p=await ctx.new_page();L=p.locator;ev=p.evaluate;p.set_default_timeout(10000)
     p.on('pageerror',lambda e:errs.append(str(e)[:220]))
     async def net(route):
      nonlocal maxpost
      r=route.request;u=urllib.parse.urlsplit(r.url)
      if u.netloc=='auth.example.org'and u.path=='/login/oauth/authorize':
       if WK:
        return await route.fulfill(status=200,content_type='text/html',body='<script>location.replace('+json.dumps(base+'/oidc/callback?state=fixture&code=synthetic')+')</script>')
       return await route.fulfill(status=302,headers={'Location':base+'/oidc/callback?state=fixture&code=synthetic','Cache-Control':'no-store'})
      if r.url.startswith('blob:'+base+'/'):return await route.continue_()
      if not r.url.startswith(base+'/'):offsite.append([u.scheme,u.hostname]);return await route.abort()
      if r.method=='POST':
       a=r.post_data_json;op=a['action'];wire.append(op);maxpost=max(maxpost,len(r.post_data_buffer))
       if '--office-chat'in sys.argv and op=='new':
        scenario.setdefault('creations',[]).append((a.get('bot'),a.get('id'),a.get('inspect',False)))
        if scenario.get('holdNew') and not a.get('inspect'):await scenario['holdNew'].wait()
       if auto and op=='snapshot' and a.get('resume') and scenario.get('holdResume'):
        scenario['hitResume'].set();await scenario['holdResume'].wait()
       if op=='start'and not LOCAL:return await route.continue_(headers={**r.headers,'x-orca-peer':'2001:db8::1'})
       if op=='chat' and a.get('lookup'):
        scenario.setdefault('lookups',[]).append(a['lookup'])
        if scenario.get('holdQuery'):await scenario['holdQuery'].wait()
        if scenario.get('queryBusy'):return await route.fulfill(status=429,json=dict(err='busy',message='查询繁忙，请稍后再试。'))
       if op=='send':
        sends.append(a)
        if scenario.get('holdSend'):await scenario['holdSend'].wait()
        if scenario.pop('dropOffer',False):setcfg(disabled=True)
       if op=='chatFile' and 'offset'in a and scenario.get('stop'):
        scenario['stopped'].append(a['offset'])
        await asyncio.sleep(.75)
       if scenario.get('down'):return await route.abort()
       if op=='appendUpload':
        scenario.setdefault('blocks',[]).append(a['offset'])
        if scenario.get('holdPart'):await scenario['holdPart'].wait()
        if scenario.get('busy'):
         scenario['busy']=False
         return await route.fulfill(status=429,body='rate limited',content_type='text/plain')
        if scenario.get('cut')and a['offset']==MB:
         scenario.update(cut=False,down=True);return await route.abort()
      return await route.continue_()
     await ctx.route('**/*',net)
     async def runjs(js):return await ev('async()=>{'+js+'}')
     async def idle():await p.wait_for_function('()=>session&&online&&!activeFetch&&!post&&!!$("input")')
     async def shot(s):await p.screenshot(path=str(OUT/(tag+'-'+s+'.png')))
     async def records():return [json.loads(x) for x in (home/'received.ndjson').read_text().splitlines()]if(home/'received.ndjson').exists()else []
     async def add(which,data):
      n=await ev('()=>draft().files.length')
      if which=='选择':
       await L('#filepick').set_input_files([dict(name=a,mimeType=t,buffer=d)for a,t,d in data])
      else:
       await L('#input').focus()
       await ev("""([how,files])=>{
        const d=new DataTransfer();for(const [name,type,b]of files)d.items.add(new File([Uint8Array.from(atob(b),v=>v.charCodeAt(0))],name,{type}));
        const drop=how==='拖放',prop=drop?'dataTransfer':'clipboardData',kind=drop?'drop':'paste';
        let e;
        try{e=drop?new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}):new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d})}catch{}
        if(!e?.[prop]?.files.length){e=new Event(kind,{bubbles:true,cancelable:true});Object.defineProperty(e,prop,{value:d})}
        $('input').dispatchEvent(e)
       }""",[which,[[a,t,std(d)]for a,t,d in data]])
      await p.wait_for_function('n=>!draft().loading&&draft().files.length===n',arg=n+len(data))
     async def dispatch(group,data,independent=False):
      n=len(await records());await L('#send').click()
      await p.wait_for_function('()=>!post&&!activeFetch',timeout=120000);await idle()
      a=await records()
      if len(a)!=n+1:raise AssertionError([group,await L('#up-note').inner_text(),await L('#toast').inner_text(),wire[-6:]])
      c=a[-1];assert c['bot']=='文案助手'and c['home']==False
      assert len(c['refs'])==len(data) and len(set(r['slot']for r in c['refs']))==len(data)
      for j,((name,typ,src),r)in enumerate(zip(data,c['refs'])):
       key='[文件'+str(j+1)+Path(name).suffix+']'
       expected=hashlib.sha256(src).hexdigest()
       assert r['label']==key and r['name']==name and r['bytes']==len(src) and r['sha256']==expected,(key,name,r)
       evs.append(dict(group=group,mime=typ,original=expected,**r))
      if independent:assert sends[-1]['text']==''
      ok(group+'收件逐字节一致且目标、编号、原名无误')
      row=await ev("()=>thread.entries.at(-1)")
      assert [f['name'] for f in row['files']]==[x[0]for x in data]and not row['missing'],[group,row]
      assert str(home)not in json.dumps(row) and not any('path'in f for f in row['files'])
      assert not await L('.chip').count()
     try:
      await p.emulate_media(color_scheme='dark')
      await p.goto(base+'/');await L('[data-cmd=login]').wait_for()
      ok('版本与入口来自启动配置',await ev("()=>loopback") is LOCAL and (await p.title()).endswith('V'+json.loads((TARGET/'release.json').read_text())['version']))
      ok('首次登录跟随系统深色',await ev("()=>document.documentElement.dataset.scheme==='dark'"))
      card=L('#gate article')
      ok('登录页仅品牌和按钮', (await card.inner_text()).split()==['Orca','统一登录'] and await card.locator('svg').count()==1 and not await card.locator('h1,small,p').count())
      box=await card.bounding_box()
      ok('紧凑居中',box['height']<190 and abs(box['x']+box['width']/2-vp['width']/2)<=1 and abs(box['y']+box['height']/2-vp['height']/2)<=1)
      await shot('登录')
      await p.emulate_media(color_scheme='light')
      await p.wait_for_function("()=>document.documentElement.dataset.scheme==='light'")
      ok('登录浅色与触控区',await card.evaluate("e=>getComputedStyle(e).backgroundColor==='rgb(255, 255, 255)'&&e.querySelector('button').getBoundingClientRect().height>=44"))
      await shot('登录浅色')
      await p.emulate_media(color_scheme='dark')
      await p.wait_for_function("()=>document.documentElement.dataset.scheme==='dark'")

      await L('[data-cmd=login]').click();await L('.botlist').wait_for()
      cookies=await ctx.cookies(base+'/')
      ok('独立会话 Cookie 属性及入口范围',len(cookies)==1 and cookies[0]['httpOnly'] and cookies[0]['secure']==(not LOCAL) and cookies[0]['sameSite']=='Strict')
      for i in range(3):
       if (await L('.botlist label').nth(i).inner_text()).find('游戏助手')<0:await L('.botlist input').nth(i).check()
      await L('[data-cmd=apply]').click();await p.wait_for_function('()=>session&&online&&!activeFetch&&!post&&!modal&&bots.length===2')
      ok('正常登录默认需要你待处理',await ev("()=>screen==='tasks'&&tab==='pending'"))
      if auto:
       from auto_refs import verify
       return await verify(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,OUT,TARGET)
      if '--office-chat' in sys.argv:
       from office_chat import verify
       return await verify(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,OUT)
      if '--file-rules'in sys.argv:
       from file_rules import verify
       return await verify(p,home,tag,tests,shot,wire,ok,errs,offsite,OUT,TARGET)
      if '--delivery-folders'in sys.argv:
       from delivery_folders import verify
       return await verify(p,home,tag,tests,shot,wire,ok,errs,offsite,OUT,TARGET)
      if '--delivery-inline' in sys.argv:
       from delivery_inline import probe
       return await probe(p,home,tag,tests,shot,wire,ok,errs,offsite,OUT,TARGET)
      if '--delivery-zip' in sys.argv:
       from delivery_zip import check_text
       return await check_text(p,home,tag,tests,shot,wire,ok,errs,offsite,OUT,TARGET)
      if '--scenes' in sys.argv:
       from scenes import check_scenes
       return await check_scenes(p,home,tag,tests,shot,wire,ok,errs,offsite,OUT,TARGET)
      if '--refs' in sys.argv:
       from refs import check_refs
       return await check_refs(p,home,tag,tests,shot,wire,ok,records,add,sends,errs,offsite,OUT,TARGET)
      if '--recovery' in sys.argv:
       from send_recovery import check_recovery
       return await check_recovery(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,OUT)
      if '--steer' in sys.argv:
       from steer import check_steer
       return await check_steer(p,home,tag,tests,shot,wire,ok,records,add,scenario,sends,errs,offsite,OUT)
      if any(x in sys.argv for x in ('--reply','--review','--office-reply')):
       from reply_flow import check_reply
       return await check_reply(p,home,tag,tests,shot,wire,ok,records,errs,offsite,OUT)
      if '--sequence' in sys.argv:
       from new_chat import check_sequence
       return await check_sequence(p,home,tag,tests,shot,wire,ok,records,add,scenario,errs,offsite,OUT)
      async def theme(name):
       if phone:
        if await L('#bar [data-cmd=back]').count():await L('#bar [data-cmd=back]').click()
        await L('#bar [data-cmd=drawer]').click()
        await p.wait_for_timeout(230)
       await L('#appearance').click()
       await L('#appearance-menu [data-choice='+name+']').click()
       await p.wait_for_function("n=>document.documentElement.dataset.appearance===n",arg=name)
       if phone:await L('.mast [data-cmd=fold]').click();await p.wait_for_timeout(230)
      await theme('light')
      await p.reload()
      await p.wait_for_function('()=>session&&online&&!activeFetch&&!post&&!modal&&bots.length===2')
      ok('重载记住手选浅色且会话有效',await ev("()=>document.documentElement.dataset.scheme==='light'"))
      await p.emulate_media(color_scheme='light');await theme('system')
      await ev("()=>startDraft(bots.find(b=>b.name==='设计助手'))")
      design='设计草稿'+('[文件1.ai]' if phone else '')
      await L('#input').fill('设计草稿');await add('选择',[('草稿.ai','',b'keep')])
      await ev("()=>window.dispatchEvent(new Event('offline'))")
      if LOCAL:ok('外网断线事件不遮蔽本机草稿',await ev("()=>online&&draft().files.length===1"))
      else:
       ok('外网短断保原位且禁发',await ev("()=>online&&weak&&$('send').disabled&&draft().files.length===1"))
       await ev("()=>{lastService=Date.now()-46000;Object.defineProperty(navigator,'onLine',{value:false,configurable:true});window.dispatchEvent(new Event('offline'))}")
       ok('外网断线隐藏对话',await ev("()=>!online&&$('shell').hidden"))
       await ev("()=>{delete navigator.onLine}")
       await ev("()=>window.dispatchEvent(new Event('online'))");await idle()
       ok('恢复后文字附件保留且无自动发送',await ev("s=>draft().files.length===1&&$('input').value===s",design) and not sends)
      await L('#recipient').click();await L('#recipient-list [role=option]',has_text='文案助手').click()
      ok('选择器切换助手隔离草稿',await ev("()=>bot().name==='文案助手'&&!draft().files.length&&!$('input').value"))
      ok('无 accept 白名单',await L('#filepick').get_attribute('accept')is None)
      def rpc():return [json.loads(x)for x in(home/'rpc.ndjson').read_text().splitlines()]if(home/'rpc.ndjson').exists()else []
      def setcfg(**cfg):put_config(home,json.dumps(cfg))
      async def wait(js):await p.wait_for_function('()=>'+js)
      async def enter(agent):
       await L('#tunePop [data-cmd=setProvider][data-id='+agent+']').click()
       await wait("!tuned().loading&&tuned().agent==='"+agent+"'")
      async def choose(cmd,k):await L('#tunePop [data-cmd='+cmd+'][data-id="'+k+'"]').click()
      async def close():await L('#input').press('Escape')
      async def fail():
       await L('#send').click();await wait('!post&&!!modal')
       await L('[data-cmd=close]').last.click();await idle()
       assert await L('.chip').count()==1 and await L('#input').input_value()=='请比较 [文件1.psd]'
      await L('#input').fill('请比较 ' if phone else '请比较 [文件1.psd]');await add('选择',[('设计稿.psd','',b'8BPS-only-synthetic')])
      await L('#tuneBtn').click()
      await wait("!tuned().loading&&tuned().agent==='claude'")
      ok('第二个助手按其默认供应商和模型进入',await ev("()=>tuned().model==='common'&&tuned().effort==='low'"))
      ok('目录只取 newChatAgents，不借用主对话',await L('#tunePop [data-cmd=setProvider]').count()==2 and not await L('[data-id=NOT_A_CHAT_PROVIDER]').count())
      await choose('setModel','image-b')
      await choose('setEffort','high')
      await enter('codex')
      ok('切换供应商后联动目录及强度',await ev("()=>tuned().model==='common'&&tuned().effort==='medium'&&tuned().models.length===3") and not await L('[data-id=image-b]').count())
      await choose('setEffort','xhigh')
      await enter('claude')
      ok('返回首个供应商保留选择',await ev("()=>tuned().model==='image-b'&&tuned().effort==='high'"))
      await choose('setModel','common')
      await enter('codex')
      ok('两边同名同 ID 的模型按供应商隔离',await ev("()=>tuned().model==='common'&&tuned().effort==='xhigh'"))
      await choose('setModel','fast')
      ok('无强度模型不会继承旧强度',await ev("()=>!tuned().effort") and not await L('[data-cmd=setEffort]').count())
      await choose('setModel','lab/deep-v1')
      await choose('setEffort','xhigh')
      ok('选择期间无创建或设置写入，草稿及附件完整',not rpc()and await L('.chip').count()==1 and await L('#input').input_value()=='请比较 [文件1.psd]')
      await ev("()=>{$('tunePop').scrollTop=0}")
      ok('弹层不溢出屏幕',await ev("()=>{const e=$('tunePop').getBoundingClientRect();return e.left>=0&&e.right<=innerWidth+1&&e.top>=0&&e.bottom<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth+1}"))
      await shot('选中供应商')
      await p.emulate_media(color_scheme='dark');await p.wait_for_timeout(160)
      ok('保持深色模式',await ev("()=>document.documentElement.dataset.scheme==='dark'"))
      await shot('深色模式')
      await p.emulate_media(color_scheme='light');await close()
      await L('#recipient').click();await L('#recipient-list [role=option]',has_text='设计助手').click()
      await wait("!tuned().loading&&tuned().agent==='codex'")
      ok('切换助手恢复其原文、文件和默认强度',await ev("s=>draft().text===s&&draft().files.length===1&&tuned().effort==='xhigh'",design))
      await L('#recipient').click();await L('#recipient-list [role=option]',has_text='文案助手').click()
      ok('切回恢复两个供应商中最后所选模型',await ev("()=>tuned().agent==='codex'&&tuned().model==='lab/deep-v1'&&tuned().effort==='xhigh'"))
      setcfg(disabled=True);await fail()
      ok('创建前供应商已撤销，阻止并保留草稿',not rpc())
      setcfg(wrongAgent=True);await fail()
      ok('Orca 返回错误供应商时停止且未写设置',[r['method']for r in rpc()]==['bots.session.start'])
      setcfg(wrongBot=True);await fail()
      ok('工作区不符拒绝首条投递，失败重试不重复建会话',len(rpc())==1)
      setcfg(ignoreTune=True);await fail()
      ok('设置调用返回成功但数据未生效，未静默改用默认模型',len(rpc())==1)
      setcfg(rejectTune=True);await fail()
      ok('强度设置失败时保留原件且未发出',len(rpc())==2 and not await records())
      setcfg();scenario['dropOffer']=True;await L('#send').click();await idle()
      ok('附件已上传但首发前供应商撤销，保持草稿且不投递',len(sends)==1 and not await records() and '供应商' in await L('#up-note').inner_text() and await L('.chip').count()==1)
      setcfg();await L('#send').click();await idle()
      a=rpc()
      ok('供应商恢复后只在手动重试时投递一次',len(await records())==1 and len([r for r in a if r['method']=='bots.session.start'])==1)
      ok('独立会话核验后原件字节与目标一致',len(await records())==1 and (await records())[0]['refs'][0]['sha256']==hashlib.sha256(b'8BPS-only-synthetic').hexdigest())
      ok('原生创建参数、实际模型、强度、首发目标和默认值均相符',a[0]['explicit'] and a[0]['provider']=='codex' and a[-1]['provider']=='codex'and a[-1]['settings']=={'model':'lab/deep-v1','effort':'xhigh'} and a[-1]['originalUnchanged'] and a[0]['target']==a[-1]['target']=='文案助手' and a[-1]['sessionId']==a[0]['sessionId']and a[0]['defaultAgent']=='claude')
      await L('#tuneBtn').click()
      ok('已有会话只显示当前会话模型',not await L('#tunePop [data-cmd=setProvider]').count()and not await L('#tunePop [data-id=image-b]').count())
      await close()
      async def begin(**cfg):
       setcfg(**cfg)
       await ev("()=>{tunes.clear();startDraft(bot())}")
       await wait("tuned()?.fresh&&!tuned().loading")
       await L('#tuneBtn').click()
      await begin(single=True)
      ok('仅一个供应商有效',await L('[data-cmd=setProvider]').count()==1 and await ev("()=>tuned().agent==='claude'"))
      await close();await begin(none=True)
      ok('无供应商明确提示',not await L('[data-cmd=setProvider]').count() and '没有提供' in await L('#tunePop').inner_text())
      await shot('不可用')
      await close();await begin(missing=True)
      ok('空目录不提供伪造模型',not await L('[data-cmd=setModel]').count()and '不可用'in await L('#tunePop').inner_text())
      setcfg();await L('[data-cmd=reloadProviders]').click();await wait('!tuned().loading&&tuned().models.length===2')
      ok('刷新目录恢复')
      setcfg(slow=True)
      await ev("()=>{loadNew('codex');loadNew('claude')}")
      await wait("!tuned().loading&&tuned().agent==='claude'")
      ok('快速点击不会串入过期响应')
      await choose('setModel','common');await close()
      await L('#input').fill('第二条合成样本');await L('#send').click();await idle()
      ok('只发文字也按供应商区分同名模型',len(await records())==2 and rpc()[-1]['provider']=='claude'and rpc()[-1]['settings']['model']=='common')
      await begin()
      await enter('codex');await close();await L('#input').fill('同名切换验证')
      await L('#send').click();await idle()
      ok('另一个同名模型首发使用了指定供应商',len(await records())==3 and rpc()[-1]['provider']=='codex'and rpc()[-1]['settings']['model']=='common')
      await begin(reuse=True)
      await close();await L('#input').fill('严禁发给主会话')
      await L('#send').click();await wait('!post&&!!modal')
      ok('原生返回已有会话时保留草稿且不发送',len(await records())==3 and await L('#input').input_value()=='严禁发给主会话')
      
      ok('无外联及脚本错误',not offsite and not errs)
      out=dict(engine='WebKit' if WK else 'Chrome',viewport=vp,tests=tests,rpc=rpc(),errors=errs,offsite=offsite)
      (OUT/(tag+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=1))
      print(tag,len(tests),'passed',flush=True)
     except BaseException:
      print('stage',tests[-2:],wire[-7:],errs,offsite,flush=True)
      try:
       print((await L('body').inner_text())[-380:],flush=True);await shot('定位')
      except:pass
      raise
    finally:await b.close()
  finally:
   if proc.returncode is None:proc.terminate()
   await proc.wait()
asyncio.run(run(sys.argv[3]=='手机'))
