"""文件拦截规则的界面实测。规则由插件自己的写入代码保存，网页只读。全部为合成文件。"""
import json,shutil,subprocess,sys
from pathlib import Path
from scenes import World
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))
from site_config import node
def panel(home,source):
 """面板保存时运行的同一份代码，写在合成主目录里。"""
 d=home/'panel-code';d.mkdir(mode=0o700)
 for f in ('rulebook.mjs','channel.mjs'):shutil.copyfile(ROOT/'plugin/src'/f,d/f)
 shutil.copyfile(source/'lib/rules.cjs',d/'rules.cjs')
 receipts=json.loads((ROOT/'config/example.json').read_text())['storage']['receipts'];shared=home/'Library/Application Support'/receipts
 code="import {rulebook} from './rulebook.mjs';const b=rulebook(process.argv[1]);for(const op of JSON.parse(process.argv[2]))await b.change(op);process.stdout.write(JSON.stringify(b.view()))"
 def run(*ops):return json.loads(subprocess.run([node(),'--input-type=module','-e',code,str(shared),json.dumps(ops)],cwd=d,check=True,capture_output=True,timeout=20).stdout)
 return run
async def verify(p,home,tag,tests,shot,wire,ok,errs,offsite,out,source):
 ev=p.evaluate;L=p.locator;w=World(home);save=panel(home,source);phone=tag=='手机'
 D=home/'Documents/Projects/design/合成交付/规则课堂/final'
 plan=w.put(D/'示例备份方案.txt','合成备份方案');w.put(D/'设备说明.txt','密'+'码：demo-value-1');w.put(D/'报价.txt','报价');w.put(D/'.草稿.txt','草稿');w.put(D/'凭据/说明.txt','x')
 w.add('0-0',dict(kind='message',role='assistant',state='completed',blocks=[dict(type='text',text=f'文件如下：\n\n- 方案：`{plan}`\n- 说明：`{D}/设备说明.txt`\n- 目录：`{D}`')]))
 w.rows['0-0'][-1]['turnScope']=dict(kind='turn',turnItemId='0-0');w.save()
 msg=L('#feed .chat-message').first;tap=lambda l:l.tap()if phone else l.click()
 async def show():
  await ev("()=>{openFolders.clear();directoryViews.clear();navigate(bots[1],bots[1].chats[0].key)}");await p.wait_for_function('()=>!activeFetch')
  await ev("()=>{const b=bots.find(v=>v.name==='设计助手');navigate(b,b.chats[0].key)}")
  await p.wait_for_function("()=>thread?.entries.length===1&&!activeFetch&&!!document.querySelector('#feed .deliver')",timeout=6000);await p.wait_for_timeout(200)
 async def folder():
  x=msg.locator('.explorer').first;await tap(x.locator('[data-cmd=listDir]').first);await p.wait_for_function("()=>[...directoryViews.values()].every(v=>!v.busy)");return await x.inner_text()
 fits=lambda:ev("()=>document.documentElement.scrollWidth<=innerWidth&&$('feed').scrollWidth<=$('feed').clientWidth+1")
 await show();text=await msg.inner_text()
 ok('被拦时写明规则和处理办法','文件名含“备份”，已拦截。可在 Mac 的网页助手面板放行。' in text)
 text=await folder();ok('目录说明被拦的件数和原因',all(x in text for x in ['3 项被拦','备份','疑似密码','隐藏文件','Mac 的网页助手面板','报价.txt'])and'凭据'not in text and'demo-value'not in text)
 ok('提示不含本机路径，不横向溢出',not await ev("h=>document.body.innerText.includes(h)",str(home)) and await fits());await msg.scroll_into_view_if_needed();await shot('被拦提示')
 seen=save();ok('面板能列出刚被拦的文件',{'示例备份方案.txt','设备说明.txt'}<={r['name']for r in seen['blocked']})
 key=next(r['id']for r in seen['blocked']if r['name']=='示例备份方案.txt');save({'kind':'release','id':key});await show()
 card=msg.locator('.deliver',has_text='示例备份方案.txt').first
 async with p.expect_download(timeout=15000)as got:await tap(card.locator('[data-cmd=download]'))
 f=await got.value;ok('单件放行后马上能下载原件',Path(await f.path()).read_bytes()==plan.read_bytes()and f.suggested_filename=='示例备份方案.txt')
 text=await folder();ok('目录里也只多出放行的这一件','示例备份方案.txt'in text and'2 项被拦'in text);await shot('放行之后')
 save({'kind':'revoke','id':key},{'kind':'switch','name':'password','on':False},{'kind':'switch','name':'hidden','on':False});await show();text=await msg.inner_text()
 ok('撤销后再次拦下','文件名含“备份”，已拦截'in text);text=await folder();ok('关掉两个开关后按新规则列出','设备说明.txt'in text and'.草稿.txt'in text and'1 项被拦'in text and'示例备份方案.txt'not in text)
 save({'kind':'reset'});await show();text=await folder();ok('恢复默认后重新拦下','3 项被拦'in text and'.草稿.txt'not in text and await fits())
 before=json.dumps(save(),sort_keys=True)
 tries=await ev("""async()=>{const out=[];for(const [a,b]of [['setRules',{rules:{hidden:false}}],['assistant.rules.change',{op:{kind:'switch',name:'hidden',on:false}}],['release',{id:'a'.repeat(64)}],['fileRules',{}]])out.push(await api(a,{...context(),...b}).then(()=>'ok',e=>e.code||'no'));return out}""")
 ok('网页改规则和放行全部被拒','ok'not in tries and json.dumps(save(),sort_keys=True)==before)
 ok('无脚本异常、外联或代发',not errs and not offsite and not set(wire)&{'send','new','deliverReply','command'})
 (out/(tag+'.json')).write_text(json.dumps({'tests':tests,'view':tag,'synthetic':True},ensure_ascii=False,indent=2));print(len(tests),'checks');return tests
