
const fs=require('fs'),path=require('path'),{randomUUID}=require('crypto'),assert=require('node:assert/strict');
const ROOT=path.resolve(process.argv[2]),loadLib=n=>require(ROOT+'/lib/'+n+'.cjs');
const {Files}=loadLib('files');
const home=fs.mkdtempSync('/private/tmp/och126-fixture-'),base=home+'/.local',dir=home+'/Documents/交付/';
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const nms=['协调助手','设备助手','应用助手','游戏助手','设计助手','文案助手'],keys=['chief','robot','code','game','design','copy'];
const local=Array.from('ABCD').map(l=>({name:l+'-2027.png',path:dir+l+'-2027.png'}));
fs.writeFileSync(dir+'作品.html','<html><script>parent.__injected=true</script><meta http-equiv="refresh" content="0;url=https://example.invalid"><h1>安全预览</h1><img src="https://example.invalid/" onerror="alert(1)"><a href="javascript:alert(1)">点击</a><iframe src="/api"></iframe></html>');
fs.writeFileSync(dir+'资料.txt','交付内容');
fs.writeFileSync(dir+'未授权.txt','禁止读取');
fs.writeFileSync(dir+'口令.txt','禁止读取');
if(!fs.existsSync(dir+'链接.txt'))fs.symlinkSync(dir+'未授权.txt',dir+'链接.txt');
function fake(){
 const bots=nms.map((name,i)=>({name,id:randomUUID(),icon:keys[i],paused:false})),chats={},items={},messages={},events={},calls=[],receipts=new Map();
 for(const [k,b] of bots.entries()){
  const now=Date.now(),cid=randomUUID(),other=randomUUID();
  chats[b.id]=[{id:cid,title:k===4?'企业新年海报选稿':'本机任务 '+(k+1),at:now,home:true},{id:other,title:'旧对话',at:now-86400000,closed:true}];
  messages[cid]=[{kind:'message',role:'user',text:'给合作伙伴做四款新年海报，我先选方向。'},{kind:'message',role:'assistant',at:now-1000,text:k===4?'草图已做好。推荐 **B 款「乘风启航」**，祝新一年携手同行。':'| 名称 | 数量 |\n|---|---|\n|样稿|3|\n```js\nconst item = 4\n```\n<img src=x onerror=alert(1)>'}];
  messages[other]=[];
  const q={eventId:'e1',text:k===4?'请选一款，附上修改意见。':'准备下一步工作',decisions:[{question:k===4?'选择一张海报':'选择意见',multi:k===0,replies:k===5?[]:['A','B','C','D'].map(label=>({label,recommended:label==='B'}))}],images:k===4?local:[]};
  const i={uid:'it_'+randomUUID(),number:k+1,owner:{botId:b.id},title:k===4?'企业新年海报定稿':'事项 '+(k+1),chat:{id:cid},version:2,updatedAt:now,lastEventId:'e1',question:q,status:k===2||k===3?'working':'needs_you',links:k===2?['作品.html','资料.txt','口令.txt','链接.txt'].map(s=>({kind:'file',ref:dir+s})):k===3?[{kind:'dispatch',state:'completed'},{kind:'dispatch',state:'working'}]:[]};
  if(i.status==='working')i.question=null;items[b.id]=[i];
  events[i.uid]=[{kind:'commented',id:'e1',actor:{kind:'bot',botId:b.id,chatId:cid},data:{text:q.text,ask:{questions:[]}},at:now}];
 }
 return {bots:async()=>bots,status:async()=>{},chats:async b=>structuredClone(chats[b.id]),items:async b=>structuredClone(items[b.id]),detail:async i=>structuredClone({item:items[i.owner.botId][0],events:events[i.uid]}),
 read:async c=>({entries:structuredClone(messages[c.id]),state:'done'}),
 create:async (b,n)=>{calls.push('create');chats[b.id].unshift({id:n,title:'独立聊天',at:Date.now()});messages[n]=[];return{sessionId:n}},
 send:async(c,p,r,replay)=>{if(receipts.has(r))return 'accepted';assert(!replay);calls.push('send');receipts.set(r,true);messages[c.id].push({role:'user',kind:'message',text:p});if(p.includes('延迟'))throw Error('lost');return 'queued'},
 wait:async r=>receipts.has(r)?{status:'done',outcome:'success'}:{status:'unproven'},
 focus:async(b,c)=>{assert(chats[b.id].some(s=>s.id===c.id));calls.push('focus');return{focused:true,chatId:c.id}},
 canAnswer:async(b,i)=>b.icon!=='robot',answer:async(i,text,r)=>{
  calls.push('answer');const rec=items[i.owner.botId][0];rec.version++;rec.status='done';rec.lastEventId='e2';rec.question=null;
  events[i.uid].push({id:'e2',kind:'commented',at:Date.now(),actor:{kind:'owner'},data:{answers:'e1',text}});return{}
 },calls,itemsRaw:items,chatsRaw:chats,messages,botsRaw:bots,events}
}
module.exports={fake,home,base,dir,loadLib,ROOT};
