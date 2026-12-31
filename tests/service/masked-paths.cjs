'use strict';
// 遮住本机路径，其余照常，允许答复。文字和路径均为合成内容。
const assert=require('node:assert/strict'),fs=require('node:fs');
const {model,start,finish}=require('./model.cjs'),{loadLib,home}=require('./fixture.cjs'),{MARK,mask,flaw}=loadLib('masks');
const {botItemAskText,BotItemAskSchema}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-ask.js');
const {botItemQuestionView}=require('/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/bot-item-question-view.js');
const cases=[],ok=t=>cases.push(t),P='/Users/demo/客户资料/春季画册/';
function ask(x,input,id='e700'){
 const t=Date.now()-60000,a=BotItemAskSchema.parse(input),e={id,kind:'commented',actor:{...x.event.actor},at:t,data:{ask:a,text:botItemAskText(a)}};
 x.events.length=0;x.events.push(e);x.i.question=botItemQuestionView(id,e.data,false,{actor:{...e.actor},at:t});x.i.version++;x.i.lastEventId=id;x.i.updatedAt=t;return e;
}
const pick=(...p)=>({answers:p.map(n=>({picks:[n],text:''})),note:''});
const clean=v=>{const s=JSON.stringify(v);assert(!/\/Users\/|客户资料|春季画册\/|\/private\/tmp/.test(s),s.match(/.{30}(?:\/Users\/|客户资料).{20}/)?.[0])};
const base={context:'三版都已导出。\n文件在 '+P+'总稿.pdf，请先看封面。',questions:[{prompt:'封面用 '+P+'封面/甲.png 还是另一版？',options:[{label:'用 '+P+'封面/甲.png 这版',detail:'来自 '+P+'一稿'},{label:'改用 '+P+'封面/乙.png 但调亮'},{label:'都不合适'}],recommended:0}]};
async function run(){
 {const x=model();ask(x,base);const {v,prep,act,ctx}=await start(x);clean(v);
  assert.equal(v.replyReason,'');assert(v.q.masked&&v.q.eligible);
  assert.equal(v.q.text.split(MARK).length-1,4);assert(v.q.text.startsWith('三版都已导出。\n文件在 \ue0100\ue011，请先看封面。'));assert(!v.q.refs[0].id&&v.q.refs[0].reason);
  assert.equal(v.q.questions[0].title,'封面用 '+MARK+' 还是另一版？');assert.deepEqual(v.q.questions[0].options.map(o=>o.label),['用 '+MARK+' 这版','改用 '+MARK+' 但调亮','都不合适']);
  ok('背景、题目、选项和选项说明里的路径都遮住，其余文字逐字保留');
  const z=await prep(pick(1));clean(z.p);assert(z.p.canSend,z.p.reason);assert(z.p.text.includes('改用 '+MARK+' 但调亮'));ok('确认内容给浏览器的仍是遮盖版');
  await assert.rejects(z.deliver({text:z.p.text.replace(MARK,P+'封面/乙.png')}));assert.equal(x.sent.length,0);
  await assert.rejects(z.deliver({text:'改成别的'}));assert.equal(x.sent.length,0);ok('浏览器改写提交内容即拒绝，零发送');
  const d=await z.deliver();clean(d);assert.equal(x.sent.length,1);assert(x.sent[0].text.includes('\n改用 '+P+'封面/乙.png 但调亮'));assert(!x.sent[0].text.includes(MARK));ok('提交给 Orca 的是当前题同序号的原选项');
  await assert.rejects(z.deliver());assert.equal(x.sent.length,1);
  finish(x);x.events.push({id:'e990',at:Date.now(),kind:'commented',actor:{kind:'owner'},data:{answers:'e700',text:x.sent[0].text}});const r=await z.read();assert(r.verified);clean(r);clean(await act('item',ctx));ok('只送一次；回读按原选项核对；结果和记录均不含原路径');}
 {const x=model();ask(x,base);const {prep}=await start(x),z=await prep(pick(0));assert(z.p.canSend);
  const swap=structuredClone(base);swap.questions[0].options[0].label='用 '+P+'封面/丙.png 这版';ask(x,swap);await assert.rejects(z.deliver(),e=>e.code==='stale');assert.equal(x.sent.length,0);ok('遮住后看起来相同、实际换了路径的新题：旧答复被拒');}
 {const x=model();ask(x,{context:'见 '+P,questions:[base.questions[0],{prompt:'选几张？',multi:true,options:[{label:P+'一.png'},{label:'第二张'},{label:'第三张 '+P+'三.png'}]}]});
  const {v,prep}=await start(x);assert.equal(v.replyReason,'');const z=await prep({answers:[{picks:[0],text:''},{picks:[2,0],text:'先这样'}],note:''});assert(z.p.canSend);await z.deliver();
  assert(x.sent[0].text.includes('第 1 题　用 '+P+'封面/甲.png 这版')&&x.sent[0].text.includes('第 2 题　'+P+'一.png、第三张 '+P+'三.png'));ok('多题多选逐题按序号还原');}
 const stay=async(name,input,why,edit)=>{const x=model();ask(x,input);edit?.(x);const {v,prep,snap}=await start(x);assert(snap.bots[0].items.find(i=>i.number===8).pending);assert.match(v.replyReason,why);clean(v);
  const z=await prep({answers:v.q.questions.map(()=>({picks:[0],text:''})),note:''});assert(!z.p.canSend&&!z.p.confirmation);clean(z.p);await assert.rejects(z.deliver());assert.equal(x.sent.length,0);ok('仍只能查看：'+name)};
 const opts=(...labels)=>({...base,questions:[{prompt:'用哪版？',options:labels.map(l=>typeof l==='string'?{label:l}:l)}]});
 await stay('两个选项遮住后相同',opts(P+'甲.png',P+'乙.png','都不要'),/看起来一样/);
 await stay('只差空格也算相同',opts('用 '+P+'甲.png','用  '+P+'乙.png'),/看起来一样/);
 await stay('背景另有密码',{...base,context:base.context+'\n密码：demo-123456'},/敏感内容/);
 await stay('选项另有令牌',opts('用 '+P+'甲.png','token=dummy-value-123'),/敏感内容/);
 await stay('路径指向密钥文件',{...base,context:'见 /Users/demo/客户资料/私钥.pem'},/敏感内容/);
 await stay('另有内部标识',{...base,context:'见 '+P+'甲.png\ntask_0123456789ab'},/敏感内容/);
 await stay('路径里有隐藏字符',{...base,context:'见 /Users/demo/客户资料/甲\u200b.png'},/敏感内容/);
 await stay('路径和正文分不清',{...base,context:'见 /Users/demo/客户资料/out里的三版'},/连在一起/);
 await stay('文件名含逗号且不在本机',{...base,context:'见 /Users/demo/客户资料/甲，乙.docx'},/连在一起/);
 await stay('遮住后仍识别原生请求',{...base,questions:[{prompt:'是否允许执行命令 '+P+'a.sh？',options:[{label:'允许'},{label:'拒绝'}]}]},/原生请求/);
 {const x=model();ask(x,opts({label:P+'甲.png',detail:'暖色'},{label:P+'乙.png',detail:'冷色'}));const {v,prep}=await start(x);assert.equal(v.replyReason,'');const z=await prep(pick(1));await z.deliver();assert(x.sent[0].text.includes(P+'乙.png'));ok('标签相同但说明不同：可区分，可答复');}
 {const x=model();ask(x,base);const {prep}=await start(x),z=await prep({answers:[{picks:[2],text:'改看 '+P+'新.png'}],note:''});assert(!z.p.canSend);assert.match(z.p.reason,/移除敏感内容/);ok('本人补充文字里的路径仍按原规则拦下');}
 {const x=model();ask(x,base);x.i.title='整理 '+P+'总稿.pdf';const {v,snap}=await start(x);clean(snap);clean(v);assert(v.title.includes(MARK));assert.equal(v.replyReason,'');ok('标题里的路径同样遮住');}
 {const x=model();ask(x,base);const {prep,s}=await start(x),z=await prep(pick(0));s.allow.clear();await assert.rejects(z.deliver());assert.equal(x.sent.length,0);ok('撤权后不能发送');}
 {const d=home+'/Documents/名称核对';fs.mkdirSync(d+'/样稿目录',{recursive:true});fs.mkdirSync(d+'/My Folder');fs.writeFileSync(d+'/甲，终版.docx','x');
  for(const [raw,want]of [[d+'/样稿目录里的三版',MARK+'里的三版'],[d+'/My Folder and pick',MARK+' and pick'],['选 '+d+'/甲，终版.docx。','选 '+MARK+'。'],['`/Users/demo/a b/c`',"`"+MARK+"`"],['~/Documents/a.md：说明',MARK+'：说明'],['C:\\demo\\b.txt 可以',MARK+' 可以']]){const m=mask(raw);assert.equal(m.text,want);assert.equal(flaw(raw,m),'')}
  for(const raw of ['foo/Users/a/b','/api/v1/users 接口'])assert(flaw(raw));ok('空格、逗号、引号和紧接正文的边界；非本机路径不放开');}
 {// 遮住的文件和文件夹：可预览、浏览、逐个下载，不给路径，不打包。
  const {dir}=require('./fixture.cjs'),d=dir+'成品229',png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
  fs.mkdirSync(d+'/第二稿',{recursive:true,mode:0o700});for(const [n,b]of [['封面.png',png],['说明.txt','核对用'],['密码.txt','x'],['第二稿/内页.png',png]])fs.writeFileSync(d+'/'+n,b,{mode:0o600});
  await new Promise(r=>setTimeout(r,30));const x=model(),e=ask(x,{context:'整套在 '+d+' ，先看 '+d+'/封面.png 。',questions:[{prompt:'用哪张？',options:[{label:'用 '+d+'/第二稿/内页.png'},{label:'都不用'}]}]});
  const at=Date.now();e.at=at;x.i.question.asked.at=at;x.i.updatedAt=at;await new Promise(r=>setTimeout(r,20));
  const {v,act,ctx,prep}=await start(x),wire=JSON.stringify(v);assert(!wire.includes(home)&&!wire.includes('/成品229'));assert.equal(v.replyReason,'');
  const [folder,cover,inner]=v.q.refs;assert(folder.browse&&folder.browse.single&&cover.id&&inner.id);assert.deepEqual(v.q.linked,[{where:'选项 1',n:2}]);assert.match(v.q.text,/整套在 \ue0100\ue011 ，先看 \ue0101\ue011 。/);
  const get=(file,more={})=>act('file',{...ctx,stamp:v.stamp,file,...more});
  assert(Buffer.compare((await get(cover.id,{offset:0})).data,png)===0);ok('背景里的文件换成卡片，凭编号取回原字节');
  const top=await get(folder.browse.id,{view:'list'}),names=top.items.map(f=>f.name);assert(!JSON.stringify(top).includes(home));assert.deepEqual(names.sort(),['封面.png','说明.txt','第二稿'].sort());ok('文件夹可浏览，含密码字样的文件不列出');
  const sub=await get(top.items.find(f=>f.directory).id,{view:'list'});assert(Buffer.compare((await get(sub.items[0].id,{offset:0})).data,png)===0);
  assert.equal((await get(top.items.find(f=>f.name==='说明.txt').id,{offset:0})).data.toString(),'核对用');ok('子文件夹可继续展开，逐个下载原件');
  await assert.rejects(get(folder.browse.id,{view:'bundle'}));await assert.rejects(get(folder.browse.id,{view:'segment',bundle:'x',offset:0}));ok('事项文件夹不提供打包');
  await assert.rejects(get('A'.repeat(28)));const z=await prep(pick(0));assert(z.p.canSend);await z.deliver();assert(x.sent[0].text.includes('用 '+d+'/第二稿/内页.png'));
  await new Promise(r=>setTimeout(r,20));fs.writeFileSync(d+'/说明.txt','改后',{mode:0o600});const again=await act('item',ctx),dirNow=again.q?.refs.find(r=>r.browse);
  if(dirNow){const l=await act('file',{...ctx,stamp:again.stamp,file:dirNow.browse.id,view:'list'}),f=l.items.find(f=>f.name==='说明.txt');assert(f.id&&f.edited);assert.equal((await act('file',{...ctx,stamp:again.stamp,file:f.id,offset:0})).data.toString(),'改后')}else assert.fail('目录应仍可浏览');ok('提问后改过的文件仍可选，标明有改动');
  {// 有改动的文件只放宽版本，不放宽任何权限。
   const cur=await act('item',ctx),G=(file,more={})=>act('file',{...ctx,stamp:cur.stamp,file,...more}),list=async()=>{root=(await act('item',ctx)).q.refs.find(r=>r.browse).browse.id;return (await G(root,{view:'list'})).items};let root;const tell=(await list()).find(f=>f.name==='说明.txt'),save=(n,b)=>fs.writeFileSync(d+'/'+n,b,{mode:0o600});
   save('说明.txt','再改一次');await assert.rejects(G(tell.id,{offset:0}));ok('列出后又改：旧编号作废，须重新展开');
   save('说明.txt','password=demo-value-123456');assert(!(await list()).some(f=>f.name==='说明.txt'));ok('改动后含凭据：不列出');
   save('说明.txt','-----BEGIN '+'PRIVATE KEY-----\nabc');assert(!(await list()).some(f=>f.name==='说明.txt'));ok('改动后含私钥：不列出');
   save('说明.txt','恢复正常');const good=(await list()).find(f=>f.name==='说明.txt');assert(good.id&&good.edited);
   save('.隐藏.txt','x');save('私钥.pem','x');save('.env','x');fs.symlinkSync('/etc/hosts',d+'/外链.txt');fs.linkSync(d+'/说明.txt',d+'/硬链.txt');save('可写.txt','x');fs.chmodSync(d+'/可写.txt',0o666);fs.mkdirSync(d+'/secrets');fs.mkdirSync(d+'/node_modules');
   const names=(await list()).map(f=>f.name);for(const n of ['.隐藏.txt','私钥.pem','.env','外链.txt','硬链.txt','说明.txt','可写.txt','secrets'])assert(!names.includes(n),n);ok('隐藏、密钥、软硬链接、他人可写和敏感目录均不列出');
   const gone=root;save('新增.txt','x');assert((await G(gone,{view:'list'})).items.some(f=>f.name==='新增.txt'));ok('文件夹里新增文件后仍可继续浏览');
   await assert.rejects(G(good.id,{offset:0}));fs.renameSync(d+'/硬链.txt',home+'/移走一.txt');fs.renameSync(d+'/说明.txt',home+'/移走二.txt');save('说明.txt','新写一份');
   for(const extra of [{path:'/etc/hosts'},{name:'说明.txt'},{ref:'x'}])await assert.rejects(G(root,{view:'list',...extra}));ok('浏览器不能指定路径或文件名');
   const live=(await list()).find(f=>f.name==='说明.txt');assert(live?.id&&live.edited);assert((await G(live.id,{offset:0})).data.length);
   const other=await start(model()).catch(()=>null);if(other)await assert.rejects(other.act('file',{...other.ctx,stamp:other.v.stamp,file:live.id}));ok('编号不能换到别的登录使用');
   // 上级改成范围外、会话移出、撤权、登录失效。
   const s=(await start(x));const c2=s.ctx,g2=(file,more={})=>s.act('file',{...c2,stamp:s.v.stamp,file,...more}),r2=s.v.q.refs.find(r=>r.browse).browse.id,f2=(await g2(r2,{view:'list'})).items.find(f=>f.name==='说明.txt');assert((await g2(f2.id,{offset:0})).data);
   s.s.allow.clear();await assert.rejects(g2(f2.id,{offset:0}));await assert.rejects(g2(r2,{view:'list'}));ok('撤权后有改动的文件和目录都不可取');
   const t=await start(x),r3=t.v.q.refs.find(r=>r.browse).browse.id,f3=(await t.act('file',{...t.ctx,stamp:t.v.stamp,file:r3,view:'list'})).items.find(f=>f.name==='说明.txt');t.s.close();await assert.rejects(t.act('file',{...t.ctx,stamp:t.v.stamp,file:f3.id,offset:0}));ok('登录结束后不可取');
   const far=home+'/Documents/私人笔记',y=model();fs.mkdirSync(far,{recursive:true});fs.writeFileSync(far+'/日记.txt','x');const e2=ask(y,{context:'见 '+far+' 与 '+home+'/Library/Preferences 。',questions:[{prompt:'行吗？',options:[{label:'行'},{label:'不行'}]}]});e2.at=y.i.question.asked.at=Date.now();const u=await start(y);assert(u.v.q.refs.every(r=>!r.id&&!r.browse&&r.reason));assert(!JSON.stringify(u.v).includes(home));ok('允许目录之外只显示原因，不能浏览');}
  x.c.shared=true;await assert.rejects(get(cover.id,{offset:0}));ok('会话移出范围后文件立即不可取');}
 console.log(JSON.stringify({checks:cases.length,cases},null,1));
}
run().catch(e=>{console.error(e);process.exitCode=1});
