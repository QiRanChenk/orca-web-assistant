'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{crc32}=require('node:zlib');
const root=path.resolve(process.argv[2]),role=process.argv[3],home=fs.mkdtempSync('/private/tmp/ow228-');
process.env.HOME=home;
require(root+'/deployment.cjs').bind(role);
const lib=x=>require(root+'/lib/'+x+'.cjs'),{Session}=lib('core'),{Files}=lib('files'),{PRIVATE}=lib('base'),{ReplyBook}=lib('replies'),{CHUNK}=lib('delivery');
fs.mkdirSync(PRIVATE,{recursive:true,mode:0o700});
const check=[],ok=(why,value=true)=>{assert(value,why);check.push(why)},wait=ms=>new Promise(r=>setTimeout(r,ms));
const uuid=crypto.randomUUID,bots=['插画','书册'].map(name=>({name,id:uuid()})),chats=bots.map(b=>['甲','乙'].map(title=>({title,id:uuid(),at:1,closed:false})));
let items=[],visible=true;
const bridge={bots:async()=>bots,chats:async b=>visible?chats[bots.findIndex(x=>x.id===b.id)]:[],items:async()=>[],wait:async()=>({}),
 read:async c=>({items:structuredClone(c.id===chats[0][0].id?items:[]),epoch:'a',orcaSessionId:c.id,state:'done'})};
const push=(text,more={})=>items.push({sequence:items.length+1,itemId:uuid(),observedAt:Date.now(),revision:1,body:{kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text}],...more}});
const D=home+'/Documents/Projects/design/测试项目/final',put=(p,x='模拟')=>{fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,x,{mode:0o600,flag:'wx'});return p};
const files=new Files({home,base:PRIVATE}),ledger=new ReplyBook(PRIVATE);
async function open(){
 const s=new Session({bridge,files,until:Date.now()+1e6,ledger}),act=(a,p={})=>s.act({...p,action:a,human:true});
 const snap=await act('grantBots',{save:true,keys:(await act('catalog')).bots.map(b=>b.key)});
 const ctx=(b=0,c=0)=>({epoch:snap.epoch,bot:snap.bots[b].key,chat:snap.bots[b].chats[c].key});
 return {s,act,ctx};
}
async function main(){
 const {act,ctx,s}=await open(),x=ctx(),chat=async()=> (await act('chat',x)).entries, q=p=>'\x60'+p+'\x60';
 const names=Array.from({length:28},(_,i)=>'图册 '+(i+1)+'.docx');
 for(const n of names)put(D+'/资料/'+n,n);
 const note=put(D+'/说明.txt','文字说明'),big=put(D+'/资料/附录.zip',crypto.randomBytes(CHUNK+194)),nested=put(D+'/资料/二级/三级/简报.md','# 测试');
 const a=put(D+'/海岸，云，实拍（修订）.msg'),b=put(D+'/原稿.png'),p=put(D+'/报告.pdf'),html=put(D+'/样张.html','<span>TEXT</span>');
 const generic=['样本.safetemplate','无后缀','图案.craftboard','纯交付.py'];for(const name of generic)put(D+'/'+name,Buffer.from([0,1,128,255]));
 put(D+'/伪装.odd','api_'+'key = "abcdefgh12345678"');
 const blocked=['test.pki','secret_store.qzl','abc.keystore','test.p12','.env','.env.txt','证书.cer','证书.p12','test.key','test.key.txt','token.txt','id_rsa','id_rsa.txt','本地凭据/a.txt','Credentials/A.txt','private-key.docx','.private/x.png','keychain/a.txt','keys/xx.txt','secret/xx.txt','证书.txt','id_ed25519.pub','账密/说明.txt','.隐藏/.abc.pdf','.gitignore','SSH/b.txt','sample.pfx','b.crt','秘密子库/.git/info','秘密子库/secret.txt'];
 for(const n of blocked)put(D+'/'+n);
 put(D+'/伪装.txt','-----BEGIN PRIVATE KEY-----');
 const bad=put(home+'/Documents/一般资料/不相关.txt');
 fs.symlinkSync(bad,D+'/跳转.txt');fs.symlinkSync(path.dirname(bad),D+'/目录跳转');
 fs.linkSync(bad,D+'/硬链接.txt');put(D+'/资料/不该显示.env','sensitive');
 const huge=put(D+'-large/x.psd','');fs.truncateSync(huge,65*1024*1024);
 await wait(15);
 push('文件在 '+q(D)+'：\n- 说明：'+q(note)+'\n- 其他：'+q(D+'/资料')+'\n- 样张：'+q(html)+'\n- 原图：'+q(b)+'\n- 版面：'+q(p)+'\n- 附件：'+a+'。');
 push(q(path.dirname(huge)));push(q(D+'/过期.txt'));push(q(note),{role:'user'});
 push(q(note),{kind:'tool-call'});push(q(note),{origin:'agent'});push(q(note),{state:'streaming'});
 const reject=['示例：','用户输入：','转述：','引用：','工具输出：','> ','“','用户说：','参考资料：','用命令打开：','cat '];
 for(const text of reject)push(text+q(note));
 for(const v of ['/',home,home+'/Documents',home+'/Documents/Projects',home+'/Documents/Projects/design',D+'/秘密子库',bad,D+'/../final/说明.txt',D+'/..',D+'/../',D+'/跳转.txt',D+'/目录跳转',D+'/目录跳转/不相关.txt',D+'/硬链接.txt',...blocked.map(n=>D+'/'+n)])push(q(v));
 push(generic.map(x=>q(D+'/'+x)).join('\n'));
 const rows=await chat(),[row,large,gone]=rows,base={...x,message:row.key};
 ok('单条纯正文无需工具记录，五文件两目录',row.files.length===5&&row.refs.filter(f=>f.browse).length===2);
 ok('MSG 裸路径的中文逗号、括号和句末标点',row.files.at(-1).name===path.basename(a)&&row.text.endsWith('。'));
 ok('不存在时有说明',gone.refs[0].reason.includes('删除'));
 ok('用户、工具、引用、命令、来源标记、未完成、敏感资料、上级与链接均无入口',rows.slice(3,-1).every(e=>!e.files.length&&!e.refs.some(r=>r.browse)));
 ok('页面只收末段和会话标识',!JSON.stringify(rows).includes(home)&&!JSON.stringify(rows).includes('/Documents/'));
 const ask=(file,opts={},cx=base)=>act('chatFile',{...cx,file,...opts}),get=f=>ask(f.id,{offset:0}),list=(id,cursor)=>ask(id,{view:'list',cursor});
 const rootId=row.refs[0].browse.id,folder=(await list(rootId)).items;
 ok('隐藏、凭据、改名私钥、证书、硬链接、嵌套仓库不在目录列表',folder.length===10&&!folder.some(f=>f.name.includes('伪装')||f.name.includes('密')));
 const extra=rows.at(-1);assert.equal(extra.files.length,4);
 for(const name of generic){
  for(const [all,key]of[[extra.files,extra.key],[folder,row.key]]){
   const file=all.find(f=>f.name===name);assert(file&&!file.preview&&!file.image&&file.mime==='application/octet-stream');
   assert((await ask(file.id,{offset:0},{...x,message:key})).data.equals(Buffer.from([0,1,128,255])));
   for(const view of ['html','text','pages'])await assert.rejects(ask(file.id,{view},{...x,message:key}));
  }
 }
 ok('正文及目录的未知格式、无后缀和源文件只下载，原名原字节，伪造预览拒绝');
 const sub=folder.find(f=>f.directory);const one=await list(sub.id),two=await list(sub.id,one.next),both=one.items.concat(two.items);
 ok('24 项分页无重漏且有类型大小',one.items.length===24&&one.next===24&&two.next===null&&both.length===30&&new Set(both.map(v=>v.id)).size===30&&both.every(v=>v.directory||v.mime&&v.size&&v.modified));
 const leaf=(await list((await list(both.find(f=>f.directory).id)).items[0].id)).items[0];
 ok('三级展开和原件',leaf.name===path.basename(nested)&&(await get(leaf)).data.equals(fs.readFileSync(nested)));
 ok('目录内文本预览',(await ask(leaf.id,{view:'text'})).text==='# 测试');
 for(const opts of [{path:note},{url:note},{name:'xxx'},{cursor:-1},{cursor:1},{cursor:99999}])await assert.rejects(ask(rootId,{view:'list',...opts}));
 for(const c of [{...base,message:large.key},{...base,...ctx(0,1)},{...base,...ctx(1)}])await assert.rejects(ask(leaf.id,{offset:0},c));
 const other=await open();await assert.rejects(other.act('chatFile',{...other.ctx(),message:row.key,file:leaf.id,offset:0}));other.s.close();
 ok('拒绝参数注入、伪页码、跨消息、会话、助手和登录');
 const bundle=await ask(rootId,{view:'bundle'});ok('打包明确已筛除部分项，跨越 2 MiB',bundle.skipped&&bundle.size>CHUNK);
 const part=offset=>ask(rootId,{view:'segment',bundle:bundle.bundle,offset});
 await assert.rejects(part(1));await assert.rejects(ask(rootId,{view:'segment',bundle:uuid(),offset:0}));
 const bytes=Buffer.concat([(await part(0)).data,(await part(CHUNK)).data]);
 let n=0,i=0;const got=new Map();
 while(bytes.readUInt32LE(i)===0x04034b50){
  const size=bytes.readUInt32LE(i+18),end=i+30+bytes.readUInt16LE(i+26),name=bytes.toString('utf8',i+30,end),v=bytes.subarray(end,end+size);
  assert.equal(crc32(v)>>>0,bytes.readUInt32LE(i+14));assert(!name.includes('..')&&!name.startsWith('/')&&!got.has(name));got.set(name,v);i=end+size;n++;
 }
 ok('ZIP 内所有条目 CRC 和原件内容，保留层次且无隐私项',n===42&&generic.every(f=>got.get(f).equals(Buffer.from([0,1,128,255])))&&!got.has("伪装.odd")&&got.get('资料/附录.zip').equals(fs.readFileSync(big))&&got.get('资料/二级/三级/简报.md').equals(fs.readFileSync(nested))&&!blocked.some(k=>got.has(k))&&!got.has('伪装.txt')&&bytes.length===bundle.size);
 await assert.rejects(ask(large.refs[0].browse.id,{view:'bundle'},{...base,message:large.key}),e=>e.message.includes('64 MB'));ok('打包超限明确拒绝');
 visible=false;await assert.rejects(list(rootId));await assert.rejects(part(0));visible=true;
 const original=items[0];items[0]={...original,revision:2};await assert.rejects(part(0));await assert.rejects(get(leaf));items[0]=original;ok('移除会话、原消息变化时已发子标识和分段均作废');
 await wait(14);const old=fs.statSync(nested);fs.writeFileSync(nested,'# 新稿');fs.utimesSync(nested,old.atime,old.mtime);
 await assert.rejects(get(leaf));await assert.rejects(part(CHUNK));const anew=(await chat())[0],fresh=await ask(anew.refs[0].browse.id,{view:'bundle'},{...base,message:anew.key});assert(fresh.size>0);
 fs.renameSync(note,note+'.保留');put(note,'其他内容');const again=(await chat())[0];
 ok('同名替换后旧编号作废，新列表给当前版本并标明有改动',again.files.some(f=>f.edited==='交付后'&&f.modified)&&!again.refs.some(r=>r.reason?.includes('改动')));
 await act('grantBots',{save:true,keys:[]});await assert.rejects(list(sub.id));await assert.rejects(get(leaf));await assert.rejects(part(0));
 ok('撤权立即拒绝列表、原件及分段，清除会话授权',!s.directoryGrants.size&&!s.dirZip);s.close();
 console.log(JSON.stringify({role,check,count:check.length,version:require(root+'/release.json').version}));
}
main().catch(e=>{console.error('通过',check.length,'最后',check.at(-1),e);process.exitCode=1});
