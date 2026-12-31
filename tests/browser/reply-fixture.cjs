'use strict';
// Only loaded in runtime.cjs with an isolated HOME, mock identity and in-memory receiver.
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:uuid}=require('node:crypto');
module.exports=({home,app,bots,lib,history,receive,epoch,fence,log})=>{
 assert(/^\/private\/tmp\/och126-test-[a-z0-9_]{8}$/.test(home)&&fs.existsSync(home+'/LAB'));
 const {profile,token}=lib('base'),tag=token(),dir=home+'/Library/Application Support/Orca 网页助手登录';
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 fs.writeFileSync(dir+'/client.json',JSON.stringify({registered:true,issuer:lib('identity').ISSUER,callback:profile.loopback+'/oidc/callback',
  clientId:token(),clientSecret:token(50),signingKey:token(),subjectTag:tag}),{flag:'wx',mode:0o600});
 const {botItemAskText,BotItemAskSchema}=require(app+'shared/bots/items/bot-item-ask.js');
 const {botItemQuestionView}=require(app+'shared/bots/items/bot-item-question-view.js');
 const labLab=process.argv.includes('--review'),desk=process.argv.includes('--office-reply');
 const base=Date.now()-120000,rows=[],pane=uuid(),submitted=new Set();
 for(const [k,b]of bots.slice(0,2).entries()){
  const c=b.chats[0],at=base-1200000;
  history.set(c.id,Array.from({length:22},(_,n)=>({itemId:uuid(),revision:1,observedAt:at+100*n,
   body:{kind:'message',role:'assistant',blocks:[{type:'text',text:n===21?'请核对印样的颜色和版心，选好后我再排下一版。':'合成记录 '+(n+1)+' · 样册校对进度'}]}})));
  if(desk)c.lastTurn={state:'completed'};
  for(let n=1;n<=(desk?k?2:103:15);n++){
   const number=n>=100?1000+n:800+k*100+n,business=n===2,updatedAt=base-60000*n;
   const ask=BotItemAskSchema.parse({context:'展馆样册只用合成数据，供校对演示。',questions:[{
    prompt:business?'是否批准印刷样册？':'本次印样验收是否通过？',options:(business?['批准','拒绝']:['验收通过','需要修改']).map(label=>({label})),recommended:0}]});
   const e={id:'e'+number,at:updatedAt,kind:'commented',actor:{kind:'bot',botId:b.id,chatId:c.id},data:{ask,text:botItemAskText(ask)}};
   const item={uid:'it_'+uuid(),number,owner:{botId:b.id},chat:{id:c.id,kind:'home',title:c.title},madeBy:{botId:b.id,chatId:c.id},
    title:business?'展馆样册印刷申请':'样册第 '+n+' 版印样验收',status:'needs_you',updatedAt,lastEventId:e.id,version:2,links:[],
    question:botItemQuestionView(e.id,e.data,false,{actor:e.actor,at:updatedAt})};
   if(labLab&&n<=9){
    if(!k&&n===1){item.number=179;c.home=false}
    require('../service/question-samples.cjs').sample(item,e,({2:'option',3:'native',4:'prompt',5:'plain',6:'accept'})[n]||'business');
    if(item.number!==179)item.lastEventId=item.question.eventId=e.id='e'+number;
   }
   if(labLab&&!k)item.chat.kind='chat';
   if(desk){
    if(number===901){
     const folder=home+'/Documents/展馆校样/',files=fs.readdirSync(folder).sort().map(name=>({name,path:folder+name,bytes:fs.statSync(folder+name).size}));
     const at=Date.now();
     const proof={id:'e8888',actor:e.actor,at,kind:'commented',data:{text:'已附色样和九份校对文件，请核对。',files}};
     const card=fs.existsSync(home+'/labCard');
     const input=BotItemAskSchema.parse({context:'展馆导览册打样完成，请核对封面和内页。',questions:[
      {prompt:'封面配色是否通过验收？',options:[{label:'验收通过'},{label:'需要修改'}]},
      {prompt:'内页保留哪些内容？',multi:true,options:[{label:'品牌故事'},{label:'合作案例'},{label:'服务流程'},...(card?[{label:'其他（请填写）'}]:[])]},
      ...(card?[{prompt:'请写下扉页标题',options:[]}]:[])]});
     e.at=at;e.data={ask:input,text:botItemAskText(input)};
     Object.assign(item,{title:'展馆导览册校样验收',version:3,updatedAt:at,description:'此次只核对展馆样册的印前校样。',doneMeans:'收到本人反馈后再整理下一版。',question:botItemQuestionView(e.id,e.data,false,{actor:e.actor,at})});
     if(card){
      item.title='展馆导览册校样验收，请确认各展区封面配色、内页栏目、扉页标题和印前校对附件';
      item.links=Array.from({length:5},(_,n)=>({kind:'dispatch',state:n<4?'completed':'working'}));
     }
     rows.push({item,events:[proof,e]});continue;
    }
    if(number===803||number===805){
     require('../service/question-samples.cjs').sample(item,e,number===803?'native':'business');
     item.lastEventId=item.question.eventId=e.id='e'+number;
    }
    if(number===804){
     const input=BotItemAskSchema.parse({context:'展馆导览册',questions:[{prompt:'扉页标题怎么写？',options:[]}]});
     e.data={ask:input,text:botItemAskText(input)};
     item.question=botItemQuestionView(e.id,e.data,false,{actor:e.actor,at:e.at});
    }
    if(number===806)item.question=null;
   }
   rows.push({item,events:[e]});
  }
 }
 return {tag,async call(method,a,opt,cfg){
  for(const r of rows){
   const i=r.item;
   if((labLab||desk)&&cfg.changeQuestion===i.number&&i.question&&i.version===(desk?2:5)){
    const e=r.events[0];
    e.data.ask.questions[0].options[0].label='已经变更的选项';
    e.data.text=botItemAskText(e.data.ask);
    i.question=botItemQuestionView(e.id,e.data,false,{actor:e.actor,at:e.at});
    i.version++;i.updatedAt=Date.now();
   }
   if(cfg.finish===i.number&&i.question){
    const e={id:'e1'+i.number,at:Date.now(),kind:'status',actor:{kind:'bot',botId:i.owner.botId,chatId:i.chat.id},data:{to:'working'}};
    r.events.push(e);Object.assign(i,{updatedAt:e.at,status:'working',question:null,lastEventId:e.id,version:i.version+1});
   }
  }
  if(method==='bots.items.list'){
   const b=bots.find(v=>v.id===a.botId);
   const items=rows.map(r=>r.item).filter(i=>i.owner.botId===b.id&&(a.all||a.statuses.includes(i.status)));
   if(desk){
    const offset=Number(a.cursor||0),end=offset+a.limit;
    return {botId:b.id,botName:b.name,items:items.slice(offset,end),nextCursor:end<items.length?String(end):null};
   }
   return {botId:b.id,botName:b.name,items};
  }
  if(method==='bots.items.show'){
   const r=rows.find(r=>r.item.uid===a.item);
   if((labLab||desk)&&cfg.missing===r.item.number)return {...r,events:[]};
   if(labLab&&cfg.readFail===r.item.number)throw Error('synthetic unavailable');
   return r;
  }
  if((labLab||desk)&&method==='agent.show'&&cfg.channelFail)throw Error('synthetic unavailable');
  const cid=a.id.slice('orca_session_id:'.length);
  assert(bots.some(b=>b.chats[0].id===cid));
  if(method==='agent.show')return {kind:'chat',orcaSessionId:cid,places:[{kind:'chat',orcaSessionId:cid,paneKey:'structured-agent-session-'+cid+':'+pane}]};
  assert.equal(method,'agent.send');
  const id=opt.orchestrationRequestId,number=Number(/^事项 #(\d+)/.exec(a.text)?.[1]);
  log({method,number,again:submitted.has(number),matched:rows.some(r=>r.item.number===number&&r.item.chat.id===cid)});
  assert(!opt.orchestrationReplayOnly&&!submitted.has(number));
  assert(rows.some(r=>r.item.number===number&&r.item.chat.id===cid));submitted.add(number);
  if(cfg.refuse)return {status:'refused'};
  await receive(a.text,cid);
  if(cfg.lose)throw Error('synthetic lost receipt');
  return {status:'accepted',receipt:{requestId:id,orcaSessionId:cid,delivery:cfg.queue?'admitted_queued':'admitted_submitted',chat:{fence,epoch,sessionId:cid}}};
 }};
};
