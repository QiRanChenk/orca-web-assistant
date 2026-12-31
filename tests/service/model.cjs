
const {fake,loadLib,base,home}=require('./fixture.cjs'),{randomUUID}=require('crypto'),assert=require('assert/strict');
const {LocalOrca,VERSION}=loadLib('orca'),{Files}=loadLib('files'),{ReplyBook}=loadLib('replies'),{Session}=loadLib('core');
const dir='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli';
const {botItemAskText,BotItemAskSchema}=require(dir+'/../shared/bots/items/bot-item-ask.js');
const {botItemQuestionView}=require(dir+'/../shared/bots/items/bot-item-question-view.js');
const CLI=dir+'/runtime/client.js';
function model(bridge=fake()){
 const bots=bridge.botsRaw,b=bots[4],c=bridge.chatsRaw[b.id][0],other=bridge.chatsRaw[b.id][1],i=bridge.itemsRaw[b.id][0];
 Object.assign(c,{title:'春季画册 · 视觉方向',home:false});
 Object.assign(other,{title:'设计主对话',home:true,closed:false});
 Object.assign(i,{number:8,title:'春季画册的封面和内页',chat:{id:c.id,kind:'chat',title:c.title},madeBy:{botId:b.id,chatId:c.id},description:'先选视觉方向，再细化排版。',doneMeans:null,updatedAt:Date.now()-420000});
 const t=i.updatedAt,event={id:'e1',kind:'commented',actor:{kind:'bot',botId:b.id,chatId:c.id},at:t};
 const ask=BotItemAskSchema.parse({context:'三月画册面向首次来访的客户，整体要轻松简洁。',questions:[
  {prompt:'封面配色选哪一款？',options:[{label:'松石青'},{label:'雾蓝',detail:'搭配米白纸张'}],recommended:1},
  {prompt:'内页保留哪些内容？',multi:true,options:[{label:'品牌故事'},{label:'合作案例'},{label:'服务流程'}]},
  {prompt:'扉页标题怎么写？',options:[]}
 ]});
 event.data={text:botItemAskText(ask),ask};
 i.question=botItemQuestionView('e1',event.data,false,{actor:{...event.actor},at:t});
 const events=bridge.events[i.uid]=[event];
 Object.assign(bridge.messages,{[c.id]:[{kind:'message',role:'user',text:'这次给来访客户看的画册，篇幅短一些。'},{kind:'message',role:'assistant',text:'我把封面、内页和扉页标题整理成了三个问题。选好后，我再排成样张。'}]});
 const extra=(k,n,title,status,age=2000)=>{
  const id=bots[k].id,chat=bridge.chatsRaw[id][0].id,uid='it_'+randomUUID();
  const item={...structuredClone(i),uid,owner:{botId:id},madeBy:{botId:id,chatId:chat},chat:{id:chat,kind:k===4?'chat':'home'},title,status,number:n,question:null,updatedAt:Date.now()-age};
  if(status==='needs_you'){
   const e={id:'e1',kind:'commented',at:item.updatedAt,actor:{kind:'bot',botId:id,chatId:chat},data:{text:title+'怎么安排？'}};
   item.question=botItemQuestionView('e1',e.data,false,{actor:{...e.actor},at:e.at});
   bridge.events[uid]=[e];
  }else bridge.events[uid]=[];
  bridge.itemsRaw[id].push(item);return item;
 };
 for(const [k,bot]of bots.entries())if(k!==4)bridge.itemsRaw[bot.id]=[];
 extra(0,16,'周五项目碰头会的时间','needs_you',1200000);
 extra(0,11,'月度回顾的议题顺序','needs_you',7800000);
 extra(0,5,'项目例会记录','done');
 extra(4,7,'样册纸张规格','needs_you',2400000);
 extra(4,10,'产品插画第二稿','working');extra(4,2,'展台海报尺寸','done');
 extra(5,9,'新品手册的英文标题','needs_you',1500000);
 extra(5,6,'三月报价单结构','working');
 const x={bridge,bots,b,c,i,event,other,events,epoch:'first',fence:3,pending:[],pane:randomUUID(),mode:'accepted',sent:[],methods:[],run:randomUUID()};
 const clone=structuredClone;
 class Stub{
  async getCliStatus(){return {result:{target:{kind:'local'},app:{pid:1,running:true,desktopWindowStatus:'available'},runtime:{runtimeId:x.run,reachable:true,state:'ready',appVersion:VERSION,capabilities:[]}}}}
  async call(method,a,opt){
   assert.equal(opt.preflightRuntimeId,x.run);x.methods.push(method);
   const bot=bots.find(b=>b.id===a.botId),chats=bridge.chatsRaw,items=bridge.itemsRaw;
   let r;
   switch(method){
    case 'bots.roster':r={bots};break;
    case 'bots.chats':r={botId:bot.id,bot:bot.name,chats:chats[bot.id].map(chat=>({...chat,lastActivityAt:chat.at}))};break;
    case 'bots.items.list':r={botId:bot.id,botName:bot.name,items:items[bot.id].filter(y=>a.all||a.statuses.includes(y.status))};break;
    case 'bots.items.show':{
     if(x.failDetail||x.failAfterSend&&x.sent.length)throw Error('test offline');
     const item=Object.values(items).flat().find(z=>z.uid===a.item);assert(item);
     if(x.update)x.update(item);
     const rows=bridge.events[a.item];
     r={item,events:x.split?(a.after?rows:[]):rows,...(x.split&&!a.after?{nextCursor:'n'}:{})};break;
    }
    case 'agent.show':{
     const id=a.id.slice('orca_session_id:'.length);
     r={kind:'chat',orcaSessionId:id,places:x.noPlace?[]:[{kind:'chat',orcaSessionId:id,paneKey:'structured-agent-session-'+(x.replaced||id)+':'+x.pane}]};break;
    }
    case 'agentSession.history':{
     const sessionId=a.sessionId;assert(Object.values(chats).flat().some(y=>y.id===sessionId));
     const v=bridge.messages[sessionId]||[];
     r={ok:true,page:{sessionId:x.badSession||sessionId,epoch:x.epoch,fence:x.fence,working:false,actionablePromptIds:x.pending,items:v.slice(-a.limit).map((body,index)=>({body,itemId:'m'+index,observedAt:t}))}};break;
    }
    case 'agent.send':{
     assert.deepEqual(Object.keys(a).sort(),['id','text']);assert.deepEqual(Object.keys(opt).sort(),['orchestrationReplayOnly','orchestrationRequestId','preflightRuntimeId']);
     assert.equal(opt.orchestrationReplayOnly,false);
     x.sent.push({id:a.id,text:a.text,request:opt.orchestrationRequestId});
     if(x.delay)await new Promise(resolve=>setTimeout(resolve,x.delay));
     if(x.mode==='drop')throw Error('lost receipt');
     if(x.mode==='refuse'){r={status:'refused'};break}
     const id=a.id.slice('orca_session_id:'.length);
     bridge.messages[id].push({kind:'message',role:'user',text:a.text});
     r={status:'accepted',receipt:{orcaSessionId:x.mode==='mismatch'?other.id:id,requestId:x.mode==='wrongReq'?randomUUID():opt.orchestrationRequestId,delivery:x.mode==='queue'?'admitted_queued':'admitted_submitted',chat:{fence:x.mode==='wrongFence'?9:x.fence,sessionId:x.mode==='wrongChat'?other.id:id,epoch:x.mode==='wrongEpoch'?'wrong':x.epoch}}};
     break;
    }
    default:x.forbidden=method;throw Error('rpc');
   }
   return {ok:true,_meta:{runtimeId:x.run},result:clone(r)};
  }
 }
 require.cache[CLI]={exports:{RuntimeClient:Stub},loaded:true,filename:CLI};
 const api=new LocalOrca();
 for(const n of ['bots','status','chats','items','detail','read','channel','send','wait','create'])bridge[n]=api[n].bind(api);
 bridge.answer=()=>{x.forbidden='answer';throw Error('owner denied')};
 return x;
}
const data={answers:[{picks:[1],text:'让标题再醒目一些'},{picks:[0,2],text:''},{picks:[],text:'从一次见面开始'}],note:'封底留一块空白，方便手写。'};
const expected='事项 #8 · 事项答复（原题 e1，版本 2）\n第 1 题　雾蓝\n补充　让标题再醒目一些\n第 2 题　品牌故事、服务流程\n第 3 题　从一次见面开始\n整体补充　封底留一块空白，方便手写。';
async function start(x=model()){
 const proof=loadLib('base').token(),identity={provider:{cfg:{subjectTag:loadLib('base').token()}},generation:1};
 const s=new Session({identity,proof,bridge:x.bridge,files:new Files({base,home}),until:Date.now()+3600000,ledger:new ReplyBook(base)});
 const act=(action,params={})=>s.act({...params,action,human:true});
 const list=await act('catalog');
 const snap=await act('grantBots',{save:true,keys:[list.bots[4].key]});
 const bot=snap.bots[0],item=bot.items.find(z=>z.number===8);
 const ctx={bot:bot.key,chat:item.chat,item:item.key,epoch:snap.epoch};
 const v=await act('item',ctx);
 const prep=async (fields=data)=>{
  const id=randomUUID(),args={...ctx,stamp:v.stamp,id};
  const intent='send-answer-v3',binding=v.answerBinding;
  const p=await act('prepare',{intent,binding,...fields,...args});
  const wire={...args,intent,binding,text:p.text,confirmation:p.confirmation,outcome:p.outcome};
  return {p,args,wire,deliver:more=>act('deliverReply',{...wire,...more}),read:()=>act('checkAnswer',args)}
 };
 return {act,s,ctx,v,prep,x,snap};
}
function finish(x,stage='done'){
 x.i.status=stage;x.i.question=null;x.i.version++;x.i.lastEventId='e2';x.i.updatedAt=Date.now();
 x.events.push({id:'e2',at:x.i.updatedAt,kind:'status',actor:x.event.actor,data:{to:stage}});
}
module.exports={model,data,expected,start,finish};

