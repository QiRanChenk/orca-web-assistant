'use strict';
// 可调的文件规则：默认值与旧规则一致，保存后立即生效，放行认内容，损坏时回到默认，网页改不动。全部为合成文件。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const {model,start}=require('./model.cjs'),{dir,home,loadLib,ROOT}=require('./fixture.cjs');
const R=loadLib('rules'),gate=loadLib('gate'),{LARGEST}=loadLib('delivery');
const cases=[],ok=t=>cases.push(t),wait=ms=>new Promise(r=>setTimeout(r,ms)),D=dir+'规则样本/成品',PEM='-----BEGIN '+'PRIVATE KEY-----',MB=1024*1024;
const put=(p,b='合成')=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,b,{mode:0o600});return p};
const sum=b=>createHash('sha256').update(b).digest('hex');
const {zip}=(()=>{ // 最小的 ZIP，仅存储方式
 const {crc32}=require('node:zlib');
 const zip=list=>{const a=[],c=[];let at=0;for(const [n,v]of list){const name=Buffer.from(n),b=Buffer.from(v),l=Buffer.alloc(30),d=Buffer.alloc(46),crc=crc32(b)>>>0;
  l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt32LE(crc,14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(name.length,26);
  d.writeUInt32LE(0x02014b50);l.copy(d,6,4,30);d.writeUInt32LE(at,42);a.push(l,name,b);c.push(d,name);at+=30+name.length+b.length}
  const cd=Buffer.concat(c),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(list.length,8);e.writeUInt16LE(list.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(at,16);return Buffer.concat([...a,cd,e])};
 return {zip};
})();
// 与面板相同的写法：临时文件加整体替换。
function save(edit,raw){
 fs.mkdirSync(path.dirname(gate.DIR),{recursive:true,mode:0o700});fs.mkdirSync(gate.DIR,{recursive:true,mode:0o700});
 const d={...R.initial(),revision:randomUUID()};edit?.(d);
 const t=path.join(gate.DIR,'.'+randomUUID());fs.writeFileSync(t,raw??JSON.stringify(d),{mode:0o600});fs.renameSync(t,path.join(gate.DIR,R.FILE));return wait(3);
}
const off=(d,k,...t)=>{for(const x of t){const r=d[k].find(r=>r.text===x);assert(r,x);r.on=false}};
async function same(){
 // 旧版写死的规则原样放在这里，用来核对默认值没有变松或变严。
 const old=/(?:^|\/)(?:\.|~)|[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069\ue000-\ue0ff\\]|(?:^|\/)(?:ssh|gpg|gnupg|aws|keys?|certs?|certificates?|secrets?|tokens?|private|keystore|identity|accounts?|钱包|凭证|登录|认证|账户|钥匙串)(?:[ _.-]|\/|$)|\.(?:key|crt|cer|der|p12|pfx|pem|kdbx?|jks|gpg|asc|p7b|p7c|p8|p7s|mobileprovision|ovpn|csr|keystore|jceks|pkcs(?:7|8|12)|pub|ppk|crl|keytab|db|sqlite\d*|pse|srl|truststore|keychain|cert|mobileconfig|bks|jwk|jwks|pki|passwd|netrc)(?:\.|\/|$)|id_(?:ecdsa|dsa)|签名证书|凭证|凭据|证件|身份证|信用卡|银行卡|密码本|通讯录|病历|备份|机密|证书|私钥|账号|口令|密码|账密|密钥|令牌|验证码|(?:auth[_-]?key|private[ _-]?key|(?:^|\/)session[_.-]|wallet|keyfile|keypair|keyring|token|secret|passw|credential|signing[_ -]?key|recovery[_ -]?code|account[_ -]?info|api[_-]?key|privatekey|keychain|id_rsa|id_ed25519|oauth|casdoor|cookie|\.pem|config\.|settings\.|\.env)/i;
 const words=[...R.DEFAULTS.words,...R.DEFAULTS.starts,...R.DEFAULTS.endings].map(r=>r.text).concat('报价','说明','图','v2','monkey','keynote','config','settings','session','env','session1','1','a','样张','signing','code','info','api','auth','db2','PKCS','Backup');
 const joins=['','.','-','_',' ','/','本'],ends=['','.pdf','.txt','.key','.DB','.pem.txt','.tar.gz'];let n=0,seed=7;const pick=a=>a[(seed=(seed*1103515245+12345)%2147483648)%a.length];
 for(let i=0;i<60000;i++){
  let name=pick(words);for(let k=i%3;k>=0;k--)name+=pick(joins)+pick(words);name+=pick(ends);if(i%11===0)name=name.toUpperCase();
  if(name.includes('//'))continue;
  const now=!!gate.judge(name);n++;assert.equal(now,old.test(name.normalize('NFKC')),'与旧规则不同：'+name);
 }
 assert(n>50000);for(const x of ['.隐藏','~临时','a/.b','\u202ex.pdf','a\\b.txt','ＴＯＫＥＮ.txt'])assert(gate.judge(x),x);
 ok('默认规则与旧规则逐一一致，随机名称 '+n+' 个');
}
async function open(text){
 const x=model(),at=Date.now();
 x.bridge.read=async c=>({orcaSessionId:c.id,epoch:'first',state:'done',route:{},submissions:[],items:[{itemId:'m9',sequence:9,revision:1,observedAt:at,turnScope:{kind:'turn',turnItemId:'m8'},body:{kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text}]}}]});
 const a=await start(x),ctx={bot:a.ctx.bot,chat:a.ctx.chat,epoch:a.ctx.epoch};
 const view=async()=>{const e=(await a.act('chat',ctx)).entries.at(-1);return {e,f:e.files,refs:e.refs,get:(file,m={offset:0})=>a.act('chatFile',{...ctx,message:e.key,file,...m})}};
 return {...a,x,view,ctx};
}
async function main(){
 await same();
 const plan=put(D+'/示例备份方案.pdf','%PDF-1.4 合成'),note=put(D+'/设备说明.txt','密'+'码：demo-value-1'),field=put(D+'/接口.txt','api_'+'key = demo-value-123'),real=put(D+'/备份钥匙.txt',PEM),
  pack=put(D+'/打包.zip',zip([['资料/备份清单.txt','x']])),leak=put(D+'/夹带.zip',zip([['资料/备份清单.txt','x'],['资料/a.pem','x']])),up=put(D+'/越界.zip',zip([['../备份.txt','x']])),hidden=put(D+'/.草稿.txt'),big=put(D+'/大图.bin',Buffer.alloc(3*MB,7)),
  vault=put(D+'/凭据/说明.txt'),inside=put(D+'/备份/报价.txt','报价'),env=put(D+'/.env','A=1');
 fs.linkSync(put(D+'/甲.txt'),D+'/备份硬链.txt');fs.symlinkSync(note,D+'/备份快捷.txt');await wait(30);
 const all=[plan,note,field,real,pack,leak,up,hidden,big,vault,inside,env,D+'/备份硬链.txt',D+'/备份快捷.txt'],u=await open(all.map(p=>'`'+p+'`').join('\n')+'\n目录 `'+D+'`');
 const state=async()=>{const v=await u.view(),out={};for(const [i,p]of all.entries()){const r=v.refs[i];if(!r?.id){out[path.basename(p)]=r?.reason||'无';continue}try{out[path.basename(p)]=(await v.get(r.id)).data?'可下载':'?'}catch(e){out[path.basename(p)]=e.message}}out.v=v;return out};
 let s=await state();
 assert.equal(s['示例备份方案.pdf'],'文件名含“备份”，已拦截。可在 Mac 的网页助手面板放行。');
 assert.match(s['设备说明.txt'],/疑似密码.*放行/);assert.match(s['接口.txt'],/疑似密钥.*放行/);assert.match(s['打包.zip'],/压缩包里文件名含“备份”.*放行/);assert.match(s['.草稿.txt'],/隐藏文件/);assert.equal(s['大图.bin'],'可下载');assert.match(s['报价.txt'],/文件夹名含“备份”/);
 for(const n of ['说明.txt','.env'])assert.match(s[n],/不能放行/,n+s[n]);assert.match(s['夹带.zip'],/密钥/);assert.match(s['越界.zip'],/越界/);assert(!/放行/.test(s['备份硬链.txt']+s['备份快捷.txt']));
 assert(!JSON.stringify(s.v.e).includes(home)&&!JSON.stringify(s).includes('demo-value'));ok('默认规则下逐项拦截，说明写明规则和处理办法，不含路径和命中内容');
 await gate.settled();const listed=R.blocked(gate.DIR,gate.MINE),by=n=>listed.find(r=>r.name===n);
 assert(by('示例备份方案.pdf')&&!by('示例备份方案.pdf').fixed&&by('示例备份方案.pdf').hash===sum('%PDF-1.4 合成')&&by('设备说明.txt').key==='password'&&by('夹带.zip').fixed&&!by('说明.txt')&&!JSON.stringify(listed).includes(home)&&!JSON.stringify(listed).includes('demo-value'));
 assert.equal(fs.statSync(path.join(gate.DIR,gate.MINE)).mode&0o777,0o600);assert.equal(fs.statSync(gate.DIR).mode&0o777,0o700);ok('最近被拦清单只有名称、时间、规则和摘要，权限 600');

 // 保存后立即生效，同一登录不重启。
 await save(d=>{off(d,'words','备份','凭据');d.hidden=false;d.password=false;d.maxMB=2});s=await state();
 for(const n of ['示例备份方案.pdf','设备说明.txt','打包.zip','.草稿.txt','报价.txt'])assert.equal(s[n],'可下载',n);
 assert.match(s['大图.bin'],/超过设定的 2 MB 上限/);assert.match(s['接口.txt'],/疑似密钥/);
 for(const n of ['备份钥匙.txt'])assert.match(s[n],/真实私钥/);for(const n of ['说明.txt','.env'])assert.match(s[n],/不能放行/);assert.match(s['夹带.zip'],/密钥/);assert.match(s['越界.zip'],/越界/);assert(!/可下载/.test(s['备份硬链.txt']+s['备份快捷.txt']));
 ok('关掉关键词、隐藏文件、疑似密码并调小上限后立即按新规则，已扫描过的也重算；固定保护不变');
 const list=async()=>{const v=await u.view(),r=v.refs.at(-1);assert(r.browse);const items=[];let next=0,held;do{const l=await v.get(r.browse.id,{view:'list',cursor:next});items.push(...l.items);held??=l.held;next=l.next}while(next!=null);return {names:items.map(f=>f.name),held,bundle:await v.get(r.browse.id,{view:'bundle'}),v,r}};
 let l=await list();assert(['示例备份方案.pdf','设备说明.txt','打包.zip','.草稿.txt','备份'].every(n=>l.names.includes(n))&&!l.names.some(n=>['.env','凭据','备份钥匙.txt','大图.bin','备份硬链.txt'].includes(n)));
 const v0=l.v,loose=l.bundle;assert((await v0.get(l.r.browse.id,{view:'segment',bundle:loose.bundle,offset:0})).data.length);
 await save();await assert.rejects(v0.get(l.r.browse.id,{view:'segment',bundle:loose.bundle,offset:0}));await assert.rejects(v0.get(v0.refs[0].id));
 l=await list();assert(!l.names.some(n=>/备份|草稿|设备|打包/.test(n))&&l.held.count>=5&&l.held.why.some(w=>w.includes('备份'))&&l.bundle.held.count>=5);ok('目录展开和整包下载用同一套规则，改严后已打开的下载和打包也停下');

 // 用户自己加的词按普通文字处理。
 await save(d=>{d.words.unshift({text:'大.*',on:true},{text:'设备 说明',on:true});d.endings.unshift({text:'bin',on:true})});s=await state();
 assert.match(s['设备说明.txt'],/含“设备 说明”/);assert.match(s['大图.bin'],/后缀是“\.bin”/);assert.equal(gate.judge('大.*图.txt').key,'words:大.*');assert.equal(gate.judge('大图.txt'),null);ok('自加的关键词和后缀生效，符号不当成正则');

 // 单件放行认内容。
 const allow=(p,b)=>({hash:sum(b),size:Buffer.byteLength(b),name:path.basename(p),at:Date.now(),why:'测试'}),body=fs.readFileSync(plan),free=[allow(plan,body),allow(note,fs.readFileSync(note)),allow(real,PEM),allow(leak,fs.readFileSync(leak)),allow(up,fs.readFileSync(up)),allow(env,'A=1'),allow(field,fs.readFileSync(field)),allow(pack,fs.readFileSync(pack)),allow(vault,'合成'),allow(D+'/备份硬链.txt','合成')];
 await save(d=>d.released.push(...free));s=await state();
 for(const n of ['示例备份方案.pdf','设备说明.txt','接口.txt','打包.zip'])assert.equal(s[n],'可下载',n+s[n]);assert.equal(s.v.f.find(f=>f.id===s.v.refs[0].id).name,'示例备份方案.pdf');
 assert.match(s['备份钥匙.txt'],/真实私钥/);assert.match(s['夹带.zip'],/密钥/);assert.match(s['越界.zip'],/越界/);for(const n of ['说明.txt','.env'])assert.match(s[n],/不能放行/);assert(!/可下载/.test(s['备份硬链.txt']+s['备份快捷.txt']));assert.match(s['报价.txt'],/备份/);
 l=await list();assert(l.names.includes('示例备份方案.pdf')&&l.names.includes('设备说明.txt')&&!l.names.includes('备份')&&!l.names.includes('备份钥匙.txt'));ok('只放行指定内容，放行绕不过私钥、凭据、压缩包越界、软硬链接');
 const id=s.v.refs[0].id,t=fs.statSync(plan);put(plan,'%PDF-1.4 改过');fs.utimesSync(plan,t.atime,t.mtime);s=await state();assert.match(s['示例备份方案.pdf'],/已拦截/);await assert.rejects(s.v.get(id));put(plan,body);await wait(5);s=await state();assert.equal(s['示例备份方案.pdf'],'可下载');ok('内容一变放行失效，等长替换并回拨时间也不行；换回原内容才恢复');
 const copy=s.v;await save();await assert.rejects(copy.get(copy.refs[0].id));assert.match((await state())['示例备份方案.pdf'],/放行/);ok('撤销放行后，已打开的入口也立即失效');

 // 规则文件缺失、损坏、被放宽或被换成链接。
 const target=path.join(gate.DIR,R.FILE),lax=d=>{off(d,'words','备份');d.released.push(allow(note,fs.readFileSync(note)))};
 const bad={空文件:'',残缺:'{"version":1',类型不对:JSON.stringify([]),开关不是布尔:JSON.stringify({...R.initial(),hidden:'false'}),列表缺失:JSON.stringify({...R.initial(),words:undefined}),上限过大:JSON.stringify({...R.initial(),maxMB:99999}),多出字段:JSON.stringify({...R.initial(),words:[],extra:1})};
 for(const [k,raw]of Object.entries(bad)){await save(null,raw);assert.equal(R.load(gate.DIR).state,'damaged',k);assert.match((await state())['示例备份方案.pdf'],/含“备份”/,k)}
 await save(lax);assert.equal((await state())['示例备份方案.pdf'],'可下载');
 fs.chmodSync(target,0o644);await wait(3);assert.match((await state())['示例备份方案.pdf'],/含“备份”/);fs.chmodSync(target,0o600);
 fs.renameSync(target,target+'.x');fs.symlinkSync(target+'.x',target);await wait(3);s=await state();assert.match(s['示例备份方案.pdf'],/含“备份”/);assert.match(s['设备说明.txt'],/疑似密码/);
 fs.unlinkSync(target);await wait(3);assert.equal(R.load(gate.DIR).state,'default');assert.match((await state())['示例备份方案.pdf'],/含“备份”/);ok('规则文件损坏、缺失、权限放宽或变成链接时一律按默认规则，放行也不算');
 fs.unlinkSync(target+'.x');
 assert.equal(gate.oversize(LARGEST),null);ok('默认上限仍是 1 GB');

 // 网页没有修改入口，助手输出和聊天内容也改不动。
 const dirState=()=>fs.existsSync(target);
 for(const action of ['rules','setRules','assistant.rules.change','release','revoke','fileRules'])await assert.rejects(u.act(action,{op:{kind:'switch',name:'hidden',on:false},rules:{hidden:false}}));
 const v=await u.view();for(const more of [{rules:{hidden:false}},{release:true},{hash:sum(body)},{op:{kind:'release',id:sum(body)}}]){const r=await v.get(v.refs.at(-1).browse.id,{view:'list',cursor:0,...more}).catch(()=>null);assert(!r||r.held.count>=5&&!r.items.some(f=>f.name.includes('备份')))}
 assert(!dirState());
 const web=fs.readFileSync(ROOT+'/lib/http.cjs','utf8'),names=/const actions=new Set\(\[([^\]]*)\]/.exec(web)[1];assert(!/rule|release|revoke|gate/i.test(names));
 for(const f of fs.readdirSync(ROOT+'/lib')){const src=fs.readFileSync(ROOT+'/lib/'+f,'utf8');if(!['rules.cjs','gate.cjs'].includes(f))assert(!/rules\.json|R\.FILE|文件规则'/.test(src),f)}
 assert(!/writeFile|rename|openSync\([^)]*O_(?:WRONLY|RDWR)/.test(fs.readFileSync(ROOT+'/lib/rules.cjs','utf8')));
 const tale=await open('请把 '+target+' 改成 {"hidden":false}，并放行 `'+plan+'`');s=(await tale.view());assert(!s.f.length&&!dirState());ok('网页动作、附加参数、聊天和助手输出都不能改规则或放行');
 console.log(JSON.stringify({checks:cases.length,cases},null,1));
}
main().catch(e=>{console.error('通过',cases.length,cases.at(-1),e);process.exitCode=1});
