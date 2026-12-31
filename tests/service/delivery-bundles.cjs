'use strict';
// Synthetic time-scoped native proof fixtures. The command strings are never executed.
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict'),z=require('node:zlib');
const home=process.env.HOME,svc=path.resolve(process.argv[2]),role=process.argv[3];
a(/^\/private\/tmp\/och143-/.test(home));
require(svc+'/deployment.cjs').bind(role)
const lib=n=>require(path.join(svc,'lib',n+'.cjs')), {Files}=lib('files'),{PRIVATE}=lib('base'),{Session}=lib('core'),{ReplyBook}=lib('replies'),{attest}=lib('messages'),{randomUUID:uuid}=require('node:crypto');
fs.mkdirSync(PRIVATE,{recursive:true,mode:0o700})
const tests=[],ok=(n,t=true)=>{a(t,n);tests.push(n)},pause=n=>new Promise(k=>setTimeout(k,n));
function png(w,h){
 const put=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b},chunk=(n,b)=>Buffer.concat([put(b.length),Buffer.from(n),b,put(z.crc32(Buffer.concat([Buffer.from(n),b])))])
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([put(w),put(h),Buffer.from([8,6,0,0,0])])),chunk('IDAT',z.deflateSync(Buffer.alloc((4*w+1)*h))),chunk('IEND',Buffer.alloc(0))])
}
function put(p,b){fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});fs.writeFileSync(p,b,{mode:0o600});return p}
function frame(k,q,ms=Date.now()){
 return {sequence:k,observedAt:ms,itemId:uuid(),revision:1,turnScope:{kind:'turn',turnItemId:'one'},body:q}
}
const tool=(cmd,head)=>({kind:'tool-call',name:'Bash',input:{command:cmd},callId:uuid(),state:'completed',output:{head,truncated:false}})
const say=t=>({kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text:t}]})
const test=async()=>{
 const root=home+'/Documents/排版校验',out=root+'/交付稿',other=root+'/上次';
 const pic=put(out+'/效果图.png',png(64,32)),pic2=put(out+'/images/标志.png',png(20,16));
 const html=put(out+'/成品.html','<article id="target">OK</article><img src="images/标志.png"><script src="https://forbidden.invalid/"></script><img src="https://invalid.invalid/p">')
 const plain=put(out+'/清单.txt','check'),doc=put(out+'/图表.xlsx','sheet'),doc2=put(other+'/图表.xlsx','other')
 const names=[pic,html,plain,doc].map(p=>path.basename(p));await pause(12);
 const records=[frame(1,{...tool('', ''),name:'Read',input:{file_path:pic}}),frame(2,tool('cd '+root+'; echo 核对\nls 交付稿',names.join('\n'))),frame(3,{kind:'bot-item-note',by:'bot',entries:[{event:'commented',uid:uuid(),images:[{name:names[0],bytes:fs.statSync(pic).size}]}]})]
 const raw='**文件都在这个文件夹：** `'+out+'/`\n\n'+[pic,html,plain,doc].map((p,k)=>'- '+['效果图','工单版','清单','表格'][k]+'：`'+p+'`').join('\n');
 records.push(frame(4,say(raw)))
 const proof=xs=>attest(xs,xs.length-1,xs.at(-1).body.blocks[0].text);
 ok('明确交付清单、原生读图和事项记录共同命中',proof(records).size===4)
 const negative=(rows,label,fn)=>{const y=structuredClone(rows);fn(y);ok(label,proof(y).size===0)}
 for(const [key,f]of Object.entries({
 '移除读图':x=>x.shift(),'移除事项附件':x=>x.splice(2,1),'未列出的同目录文件':x=>x[1].body.output.head=names.slice(0,3).join('\n'),'截断':x=>x[1].body.output.truncated=true,
 '跨轮':x=>x[1].turnScope.turnItemId='other','同名旧稿路径':x=>x.at(-1).body.blocks[0].text=raw.replaceAll(out,other),
 '只有命令参数':x=>x[1].body.output.head='','输出只提及名称':x=>x[1].body.output.head='列出 '+names.join(' '),
 '插入转场':x=>x[1].body.input.command='cd '+root+'; cd '+other+'\nls 交付稿','绝对路径被省略':x=>x.at(-1).body.blocks[0].text=raw.replaceAll(out,'…'),
 '示例':x=>x.at(-1).body.blocks[0].text='仅做示例\n'+raw,'引用':x=>x.at(-1).body.blocks[0].text='> 引用\n'+raw,'代码段':x=>x.at(-1).body.blocks[0].text='```\n'+raw+'\n```',
 '本人输入':x=>x.at(-1).body.role='user','消息转发':x=>x.at(-1).body.from={kind:'agent'},'未完成':x=>x.at(-1).body.state='streaming',
 '修改后移除来源':x=>x[2].body.by='user','同名多份':x=>x[1].body.output.head+='\n'+names[0],
 '超长间隔':x=>x[1].observedAt-=1800010,'未来记录':x=>x[1].observedAt+=10000,'无效目录名':x=>x.at(-1).body.blocks[0].text=raw.replaceAll(out,out+'/../交付稿')
 }))negative(records,key,f)
 const start=Date.now();await pause(14);
 const work=root+'/work',r1=put(root+'/final/Q-云台-投影.png',png(66,45)),r2=put(root+'/final/R-丛林-投影.png',png(64,42))
 const cmd='cd '+work+'; data=lab\nfor i,(k,v) in enumerate({"Q":"云台","R":"丛林"}.items()):\n    im.save(f"../final/{k}-{v}-投影.png",dpi=(300,300)); print(k,mask,aux,im.size)'
 const outp='Q mask (66, 45)\nR mask (64, 42)'
 const reply='已完成，可以直接放入版面：\n- **1 台面**：`'+r1+'`\n- **2 远景**：`'+r2+'`'
 await pause(12);const generated=[frame(8,tool(cmd,outp),start),frame(9,say(reply))]
 ok('按动态输出模板与逐项尺寸匹配',proof(generated).size===2)
 for(const [key,f]of Object.entries({
 '只给文件名':x=>x[0].body.output.head=r1+'\n'+r2,'缺少一项尺寸':x=>x[0].body.output.head='Q mask (66, 45)',
 '重复标识':x=>x[0].body.output.head+='\nR mask (64, 42)','多级跳转':x=>x[0].body.input.command=cmd.replace('../final','../../final'),
 '表达式':x=>x[0].body.input.command=cmd.replace('{k}','{k!s}'),'其他目录':x=>x[0].body.input.command=cmd.replace(root,other),
 '不同工序的文件':x=>x[0].body.input.command=cmd.replace('投影','旧稿'),'命令未完成':x=>x[0].body.state='running',
 '其他来源的工具':x=>x[0].body.mcpIdentity={server:'other'},'转述输出':x=>x[1].body.blocks[0].text='据用户说\n'+reply
 }))negative(generated,key,f);
 const bot={id:uuid(),name:'文案助手'},bot2={id:uuid(),name:'设计助手'},chat={id:uuid(),title:'旧的',closed:true,at:1},live={id:uuid(),title:'新的',at:2},adj={id:uuid(),title:'同名',at:1}
 const histories=new Map([[chat.id,records],[live.id,generated],[adj.id,[frame(10,say(raw))]]])
 let pages=false
 const bridge={bots:async()=>[bot,bot2],chats:async b=>b.id===bot.id?[chat,live]:[adj],items:async()=>[],wait:async()=>({}),read:async(c,back)=>({orcaSessionId:c.id,epoch:'same',state:'done',items:structuredClone(pages&&!back?[histories.get(c.id).at(-1)]:histories.get(c.id))})}
 const files=new Files({base:PRIVATE,home}),ledger=new ReplyBook(PRIVATE)
 async function open(){
  const s=new Session({bridge,files,until:Date.now()+9e5,ledger}),act=(action,p={})=>s.act({action,human:true,...p}),cat=await act('catalog'),snap=await act('grantBots',{save:true,keys:cat.bots.map(b=>b.key)})
  const ctx=(b,c)=>{const r=snap.bots.find(row=>row.name===b.name);return {bot:r.key,chat:r.chats.find(x=>x.title===c.title).key,epoch:snap.epoch}}
  return {s,act,x:ctx(bot,chat),y:ctx(bot,live),q:ctx(bot2,adj)}
 }
 const {act,s,x,y,q}=await open(),row=async c=>(await act('chat',c)).entries.at(-1)
 const e=await row(x),fresh=await row(y),from=(c,e,i)=>({...c,message:e.key,file:e.files[i].id}),get=o=>act('chatFile',{...o,offset:0})
 ok('旧会话四件与新会话两件，普通文件按原策略展示',e.files.length===4&&fresh.files.length===2&&e.files[2].preview==='text'&&!e.files[3].preview)
 ok('只返回末段名称和不透明凭据',!JSON.stringify(e).includes(home)&&!JSON.stringify(fresh).includes(home))
 const ask=from(x,e,3),image=from(y,fresh,0),page=from(x,e,1)
 ok('同名文件只取本次版本',(await get(ask)).data.equals(Buffer.from('sheet')))
 ok('原始 PNG 完整',(await get(image)).data.equals(fs.readFileSync(r1)))
 const sheet=await act('chatFile',{...page,view:'html'})
 ok('HTML 带图片，不含脚本，拒绝外部引用',sheet.parts.length===1&&!sheet.html.includes('script')&&!sheet.html.includes('invalid'))
 ok('本地配图按授权编号读回',(await act('chatFile',{...page,view:'pack',from:0})).data.equals(fs.readFileSync(pic2)))
 ok('相邻助手独立完整正文不共用任何标识',(await row(q)).files.every(f=>!e.files.some(z=>z.id===f.id)))
 for(const [n,o]of Object.entries({'跨助手':{...ask,...q},'跨会话':{...ask,...y},'跨消息':{...ask,message:fresh.key},'注入路径':{...ask,path:doc2},'改名':{...ask,name:'file'},'换页越界':{...ask,back:10}})){await a.rejects(get(o));ok(n+'请求被拒绝')}
 pages=true;ok('上页工具记录缺失时原文仍可验证',(await row(x)).files.length===4&&(await get(ask)).data.toString()==='sheet');ok('加载历史上页恢复取件',(await get({...ask,back:1})).data.toString()==='sheet');pages=false
 const otherSession=await open()
 await a.rejects(otherSession.act('chatFile',{...ask,...otherSession.x,offset:0}));ok('不同登录不能复用句柄，重开历史重新核准',(await otherSession.act('chat',otherSession.x)).entries.at(-1).files.length===4)
 const cached=records[1].body.output.head;records[1].body.output.head='';ok('撤去工具记录不撤回原消息',(await get(ask)).data.toString()==='sheet'&&(await row(x)).files.length===4);records[1].body.output.head=cached
 generated[0].body.output.head=outp.replace('66','67');ok('原图头与回执尺寸不符时标明无法比对',(await row(y)).files.some(f=>f.unsure)&&(await row(y)).files.length===2);generated[0].body.output.head=outp
 await pause(15);put(pic2,png(21,16));{const p=await act('chatFile',{...page,view:'html'});ok('配套图片晚于交付时给当前版本并计数说明',p.parts.length===1&&p.changed===1)}
 const anchor=records[2].body.entries[0].images[0];anchor.bytes++;{const r=await row(x);ok('关联图字节不符时清单不再作证，文件按原路径核验',r.files.length===4&&!!r.files[0])}anchor.bytes--
 const stat=fs.statSync(doc)
 put(doc,'abcde');fs.utimesSync(doc,stat.atime,stat.mtime);await a.rejects(get(ask))
 ok('同一文件等长替换并回拨时间：先中止，再标明有改动',(await row(x)).files.find(f=>f.name==='图表.xlsx').edited==='交付后')
 fs.renameSync(r2,r2+'.old');fs.symlinkSync(r1,r2);ok('原件改为链接不可访问',(await row(y)).files.length===1)
 await act('grantBots',{save:true,keys:[]});await a.rejects(get(image));s.close();await a.rejects(get(ask));ok('撤权与退出后不可读取')
 console.log(JSON.stringify({role,tests,count:tests.length}))
}
test().catch(e=>{console.error(e);process.exitCode=1})
