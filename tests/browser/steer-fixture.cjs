'use strict';
// Only imported from tests/runtime.cjs after its isolated HOME assertion.
const assert=require('node:assert/strict'),{randomUUID:uuid}=require('node:crypto');
const ops=new Map();
module.exports=async ({a,opt,method,cfg,history,sessions,bots,epoch,fence,receive,log,samples,app})=>{
 const {agentJournalSubmissionKey:key}=require(app+'shared/agent-session/journal/agent-session-journal-item-key.js');
 const cid=a.sessionId||a.id?.split(':')[1]||ops.get(a.requestId)?.cid,agent=sessions.get(cid);
 const turn=cfg.turn||1,working=cfg.working!==false,turnItemId='item-'+turn;
 assert(agent&&cfg.steerTest);
 const gen=cfg.epoch||epoch,scope=cfg.fence||fence;
 if(method==='agentSession.options'){
  return {current:{model:'common',effort:agent==='codex'?'high':'low'},models:samples(agent),steering:cfg.queueOnly?'queue':'inject',conversationCommands:[]};
 }
 if(method==='agent.send'){
  const req=opt.orchestrationRequestId,prior=ops.get(req);
  assert.deepEqual(Object.keys(a).sort(),a.now?['id','now','text']:['id','text']);
  if(opt.orchestrationReplayOnly){
   assert(prior&&prior.cid===cid&&prior.text===a.text&&prior.now===!!a.now);
   log({method:'inspect',agent,now:!!a.now});
   if(cfg.delayReceipt)throw Error('synthetic receipt not ready');
   return prior.response;
  }
  assert(!prior);
  const target=bots.find(x=>x.chats.some(c=>c.id===cid)).name;
  log({method,agent,target,now:!!a.now,turn,tool:!!cfg.tool,queued:!!cfg.queued});
  if(cfg.refuse)return {status:'refused',code:'agent_unavailable'};
  const id=uuid(),fingerprint=uuid(),queued=!!cfg.queued,now=!!a.now;
  if(cfg.reproduce)fsWriteAfterAdmission();
  function fsWriteAfterAdmission(){
   require('node:fs').writeFileSync(require('node:os').homedir()+'/changed',JSON.stringify({...cfg,reproduce:false,fence:scope+1,noTurn:true,working:true}));
  }
  const response={status:'accepted',receipt:{requestId:req,orcaSessionId:cfg.wrong?uuid():cid,delivery:queued?'admitted_queued':'admitted_submitted',
   chat:{operationId:id,fence:scope,epoch:gen,sessionId:cid,fingerprint}}};
  const op={id,cid,now,text:a.text,queued,fingerprint,response,scope,gen,
   providerItemId:uuid(),answerLink:cfg.answer,answered:cfg.other?'another-turn':turnItemId,steer:now&&!cfg.noEvidence,edited:cfg.edited,
   outcome:cfg.failed?'failure':'success',provider:agent,shared:cfg.shared};
  ops.set(req,op);
  if(!queued){
   await receive(a.text,cid);
   const row=history.get(cid).at(-1);row.itemId=key(id);
   if(now)row.turnScope={kind:'turn',turnItemId:op.answered};
  }
  if(cfg.answer){
   const items=history.get(cid),turnId=uuid(),who=cfg.answer==='provider'?op.providerItemId:key(op.id);
   items.push({itemId:turnId,observedAt:Date.now(),body:{kind:'turn',turnId:uuid(),state:'completed',userItemId:who,outcome:'success'}});
   items.push({itemId:uuid(),observedAt:Date.now(),turnScope:{kind:'turn',turnItemId:turnId},body:{kind:'message',role:'assistant',state:'completed',blocks:[{type:'text',text:'合成回复'}]}});
  }
  if(cfg.lose)throw Error('synthetic timeout after admission');
  return response;
 }
 if(method==='agent.wait'){
  const op=ops.get(a.requestId);assert(op);
  const common={requestId:a.requestId,orcaSessionId:cid};
  if(cfg.delayReceipt||cfg.waitUnknown)return {requestId:a.requestId,status:'unproven',reason:'receipt_unavailable'};
  if(cfg.waitFence)return {...common,status:'fenced',reason:'session_replaced'};
  if(op.queued&&!op.released)return {...common,status:'timed_out',stage:'queued'};
  if(cfg.wait||op.shared)return {...common,status:'timed_out',stage:'turn_running'};
  return {...common,status:'done',turn:op.now?'shared':'own',outcome:op.outcome};
 }
 assert.equal(method,'agentSession.history');
 const submissions=[],queuedMessages=[];
 for(const op of ops.values()){
  if(op.cid!==cid||op.gen!==gen||(!cfg.handover&&op.scope!==scope)||cfg.truncated)continue;
  if(op.queued&&!op.released){
   if(cfg.release){
    op.released=uuid();
    await receive(op.text,cid);
    history.get(cid).at(-1).itemId=key(op.released);
   }else{queuedMessages.push({messageId:op.id});continue}
  }
  const s={clientMessageId:op.released||op.id,providerItemId:op.providerItemId,fence:cfg.handover?scope:op.scope,dispatchState:'accepted',payloadFingerprint:op.edited?'edited':op.fingerprint};
  if(op.released)s.queuedMessageId=op.id;
  if(op.steer)s.answeredInTurn={turnItemId:op.answered,via:'steer'};
  submissions.push(s);
 }
 const items=cfg.truncated||cfg.isolate?[]:[...(history.get(cid)||[])];
 if(cfg.scenes){
  const sample=JSON.parse(require('node:fs').readFileSync(require('node:os').homedir()+'/scenes.json'))['1-0'];
  if(agent==='claude')items.push(...sample);
 }
 if(cfg.tool)items.push({itemId:'tool',observedAt:Date.now(),body:{kind:'tool-call'},turnScope:{kind:'turn',turnItemId}});
 // A synthetic overlapping older page deliberately repeats a native user event.
 if(a.direction==='before')return {ok:true,page:{sessionId:cid,epoch:gen,fence:scope,working,submissions,hasOlder:false,items:items.slice(0,1)}};
 return {ok:true,page:{sessionId:cid,epoch:gen,fence:scope,working,submissions,queuedMessages,hasOlder:!!cfg.overlap||!!cfg.truncated,window:{nextCursor:{epoch:gen,sequence:2}},
  latestTurn:cfg.noTurn?undefined:{itemId:turnItemId,turn:{turnId:'turn-'+turn,state:working?'running':'completed'}},
  actionablePromptIds:cfg.prompt?['p']:[],items:items.slice(-a.limit)}};
};
