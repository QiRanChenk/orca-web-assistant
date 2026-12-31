import {canCare,assignPetLane,release,corner} from './corner.js';
import {advance,reserve} from './traffic.js';
import {activity} from './activity.js';
// Only consume the session projection. No RPC, storage or scheduling.
export const roles=['robot','code','chief','game','design','copy'];
export const colors={robot:'#77d9b0',code:'#9faaff',chief:'#66dfdf',game:'#db95ff',design:'#76aaff',copy:'#ffb052',other:'#76d9db'};
export const labels={work:'运行中',wait:'等候',idle:'空闲',unknown:'状态未知'};
const text=v=>typeof v==='string'?v.slice(0,220):'';
const rank=k=>roles.includes(k)?roles.indexOf(k):roles.length;
const crewRank=w=>['work','rest','unknown','failed','done'].indexOf(w.state);
const time=o=>Number.isFinite(o.when)?o.when:0;
export function project(raw, memory=new Map()){
 if(!raw?.online||!Array.isArray(raw.bots))return {hidden:true,people:[],files:[],partial:true};
 const keys=new Set(),ids=new Set(),people=[],files=[],occupied=new Set();
 let partial=false;
 const bots=raw.bots.slice().sort((a,b)=>rank(a.icon)-rank(b.icon)||String(a.officeId).localeCompare(String(b.officeId)));
 for(const b of bots){
  const id=text(b.officeId);
  if(!id||!b.key||keys.has(b.key)||ids.has(id))return {hidden:true,people:[],files:[],partial:true};
  ids.add(id);keys.add(b.key);
  const old=memory.get(id);
  const role=old?.role||(roles.includes(b.icon)?b.icon:'other');
  const slot=Number.isSafeInteger(b.officeSlot)&&b.officeSlot>=0?b.officeSlot:old?.slot;
  const chats=new Map((b.chats||[]).map(c=>[c.key,c]));
  const items=new Map();
  let valid=b.itemsFailed===false&&Array.isArray(b.items)&&Array.isArray(b.chats);
  if(valid)for(const i of b.items){
   if(!i.key||!i.limited&&(!i.chat||!chats.has(i.chat))){valid=false;break}
   if(!items.has(i.key)||time(i)>=time(items.get(i.key)))items.set(i.key,i);
  }
  if(!valid){partial=true;items.clear()}
  const name=text(b.name)||'未命名助手';
  const {work,hold}=activity(b,chats,items.values(),valid);
  const concurrent=work.length;
  // 组员按派工去重。负责人自己是否在做，只看本人会话或没有派工的进行中事项。
  const crew=new Map();
  if(valid&&!b.paused)for(const i of items.values())if(!i.done&&Array.isArray(i.desk?.crew))
   for(const w of i.desk.crew)if(w?.key&&!crew.has(w.key))crew.set(w.key,{key:text(w.key),title:text(w.title),state:text(w.state),agent:text(w.agent),minutes:w.minutes,number:i.number});
  const team=[...crew.values()].sort((a,b)=>crewRank(a)-crewRank(b)||a.key.localeCompare(b.key));
  const own=work.some(r=>r.own)||(b.chats||[]).some(c=>c.working&&!c.closed);
  // Items in progress, once per key, on the same terms as the sidebar.
  // Runs and working chats are never a substitute for this number.
  const active=[...items.values()].filter(i=>i.working===true).length;
  const vague=hold.some(row=>row.state==='状态未知');
  const pending=[...items.values()].filter(i=>i.pending===true&&!i.snooze&&!i.done);
  for(const i of pending){
   const count=Number.isSafeInteger(i.questions)&&i.questions>=0?i.questions:null;
   files.push({id,bot:b.key,key:i.key,chat:i.chat,name,title:text(i.title),number:i.number,count,when:time(i),reply:text(i.officeReply),limited:!!i.limited});
  }
  const waiting=[...items.values()].some(i=>i.waiting&&!i.done);
  const idle=!hold.some(row=>!row.pending)&&b.rest===true&&!b.paused&&valid&&!waiting&&!concurrent;
  const state=b.paused?'unknown':concurrent?'work':!valid?'unknown':waiting||pending.length?'wait':idle?'idle':active&&!vague?'wait':'unknown';
  const p={id,role,name,slot,state,active,concurrent,work,hold,crew:team,own,pending:pending.length,canVisit:idle&&!!pending.length,partial:!valid,paused:!!b.paused};
  if(slot!==undefined&&!occupied.has(slot))occupied.add(slot);else p.slot=undefined;
  people.push(p);
 }
 for(const p of people){
  if(p.slot===undefined){let n=0;while(occupied.has(n))n++;p.slot=n;occupied.add(n)}
  memory.set(p.id,{slot:p.slot,role:p.role});
 }
 for(const key of memory.keys())if(!ids.has(key))memory.delete(key);
 people.sort((a,b)=>a.slot-b.slot);files.sort((a,b)=>b.when-a.when||a.key.localeCompare(b.key));
 return {people,files,partial,hidden:false};
}
export const width=20.2, wall=13.84, pitch=5.98, columns=3;
export const deskAt=slot=>[2.265+(slot%columns)*4.19,2.04+Math.floor(slot/columns)*pitch];
// A chair is a stop on a real aisle. The yaw points through the working
// surface, and stays tied to the occupant even when the list is reordered.
const seatPose={
 robot:[-.308,1.313,2.34],code:[.322,1.294,-2.748],design:[-.399,1.323,2.457],
 game:[-.448,1.284,2.884],copy:[.114,1.283,-2.817],chief:[.203,1.278,-2.846],
 other:[-.162,1.289,2.935]
};
export const poseFor=p=>seatPose[p.role]||seatPose.other;
export const cross=row=>2.04+row*pitch+2.91;
export function layout(people){
 const rows=Math.max(2,...people.map(p=>Math.floor(p.slot/columns)+1));
 const rooms=cross(rows-1)+2.26;
 return {rows,rooms,front:rooms+4.96};
}
// Every activity is an alcove, outside the continuous through lanes.
export const spine=13.104;
export function graphFor(people){
 const {rows,rooms:z}=layout(people),nodes=new Map(),links=new Map(),stops=[];
 const connect=(a,b)=>{links.get(a).push(b);links.get(b).push(a)};
 const add=(key,x,y,prev,angle=0,activity='')=>{
  nodes.set(key,{key,x,z:y,angle,activity});links.set(key,[]);
  if(prev)connect(key,prev);
  if(activity)stops.push(key);
 };
 const lanes=Array.from({length:rows},()=>[]);
 const lane=(key,x,row)=>{lanes[row].push(key);add(key,x,cross(row))};
 for(let i=0;i<rows;i++){
  lane('cross'+i,spine,i);if(i)connect('cross'+i,'cross'+(i-1));
 }
 for(const p of people){
  const [x,d]=deskAt(p.slot),row=Math.floor(p.slot/columns),[dx,dz,yaw]=poseFor(p);
  lane('lane'+p.id,x+dx,row);add('seat'+p.id,x+dx,d+dz,'lane'+p.id,yaw);
  const side=dx>0?-1.363:1.363;
  lane('side'+p.id,x+side,row);
  add('peer:'+p.id,x+side,d+1.513,'side'+p.id,Math.atan2(-side,-1.85),'peer');
 }
 // The left aisle beside the director's desk is kept clear of visitors.
 add('junction',14.514,9.491,'cross1');add('gate',16.11,9.491,'junction');
 assignPetLane(add);
 add('westDoor',14.514,5.46,'junction');add('backDesk',14.514,2.448,'westDoor');
 add('officeChair',17.625,2.718,'backDesk',-.185);
 lane('ledge',.983,0);add('stretch',.983,6.302,'ledge',-1.31,'stretch');
 lane('plant',4.038,0);add('water',4.038,6.29,'plant',.231,'water');
 lane('shelf',1.806,rows-1);add('read',1.806,cross(rows-1)+1.306,'shelf',.51,'read');
 for(const [zone,x]of [['gym',5.707],['game',7.608],['tea',14.436]]){
  lane(zone+'A',x,rows-1);add(zone+'B',x,z+4.283,zone+'A');
 }
 add('mat',4.012,z+4.283,'gymB');add('yoga',4.012,z+2.992,'mat',.19,'yoga');
 add('gymC',2.032,z+4.283,'mat');add('gym',2.011,z+2.356,'gymC',Math.PI+.051,'gym');
 add('gameC',9.32,z+4.283,'gameB');add('arcade',9.32,z+2.687,'gameC',Math.PI,'game');
 add('gameD',11.30,z+4.283,'gameC');add('arcade2',11.30,z+2.687,'gameD',Math.PI,'game');
 add('teaC',16.367,z+4.283,'teaB');add('tea',16.367,z+1.863,'teaC',.389,'tea');
 add('teaD',19.033,z+4.283,'teaC');add('coffee',19.127,z+2.617,'teaD',2.806,'coffee');
 for(const line of lanes){
  line.sort((a,b)=>nodes.get(a).x-nodes.get(b).x);
  for(let i=1;i<line.length;i++)connect(line[i-1],line[i]);
 }
 function path(from,to){
  if(from===to)return [];
  const seen=new Map([[from,null]]),q=[from];
  for(const k of q)for(const n of links.get(k)||[]){
   if(seen.has(n))continue;
   seen.set(n,k);
   if(n===to){const route=[];for(let v=n;v!==from;v=seen.get(v))route.push(v);return route.reverse()}
   q.push(n);
  }
  throw Error('缺少可达通道');
 }
 return {nodes,links,path,stops,rooms:z,rows};
}
const tastes={robot:'gym',code:'game',chief:'peer',game:'game',design:'water',copy:'read',host:'coffee'};
const dwell={peer:[5.1,9.1],read:[12,22],tea:[14,23],gym:[10,19],coffee:[11,17],water:[5,9],stretch:[6,10],game:[11,20],yoga:[8,14]};
const free=p=>p.state==='idle'&&!p.pending&&!p.partial&&!p.paused&&!p.concurrent&&!p.hold?.length;
export class Floor{
 constructor(random=Math.random){
  this.random=random;this.actors=new Map();this.served=new Set();this.cast=[];this.clock=0;this.handling=true;
 }
 time(low,high){return low+this.random()*(high-low)}
 spawn(p,seat){
  const n=this.graph.nodes.get(seat);
  return {p,seat,x:n.x,z:n.z,angle:n.angle,node:seat,route:[],target:seat,phase:this.random()*6.28,
   sit:1,arrived:this.clock,ready:this.clock+this.time(.78,4.62),history:[],stride:0,speed:this.time(2.01,2.57),wave:0};
 }
 update(data,reduce=false){
  if(data.hidden){
   this.actors.clear();this.cast=[];this.served.clear();this.graph=this.boss=null;this.files=[];this.shape='';return
  }
  const {people,files}=data,shape=JSON.stringify(people.map(p=>[p.id,p.role,p.slot]));
  if(shape!==this.shape){
   this.shape=shape;this.actors.clear();this.graph=graphFor(people);
   for(const p of people)this.actors.set(p.id,this.spawn(p,'seat'+p.id));
   // A purely local actor, deliberately outside all Bot maps and selections.
   this.boss=this.spawn({slot:-1,role:'host',state:'unknown'},'officeChair');
   this.boss.ready=this.clock+this.time(2.2,6.6);
   this.cast=[...this.actors.values(),this.boss];
  }
  for(const p of people)this.actors.get(p.id).p=p;
  const requests=new Set(files.map(f=>f.key));
  for(const k of this.served)if(!requests.has(k))this.served.delete(k);
  this.files=files;this.safe=people.length>0&&!data.partial&&!people.some(p=>p.partial||p.paused||p.state==='unknown');
  this.assign(reduce);
 }
 activity(key){return this.graph.nodes.get(key)?.activity||''}
 move(a,target,urgent=false,snap=false){
  if(a.target===target&&!a.retry)return true;
  const previous=a.target;
  if(snap){
   const n=this.graph.nodes.get(target);
   Object.assign(a,{node:target,target,angle:n.angle,x:n.x,z:n.z,route:[],arrived:this.clock,sit:+(target===a.seat||target==='tea'),stride:0,retry:false});
  }else if(!reserve(this,a,target,urgent?3.59:a.speed,urgent)){
   if(urgent)a.retry=true;
   return false;
  }
  release(this,a,previous,target);
  a.origin=previous;a.wave=0;
  return true;
 }
 canPeek(a,key){
  if(!key.startsWith('peer:'))return true;
  const id=key.slice(5),b=this.actors.get(id);
  return b&&b!==a&&!b.p.crew?.length&&this.watch!==id&&b.node===b.seat&&!b.route.length&&['work','idle'].includes(b.p.state);
 }
 options(a){
  const taken=new Set(this.cast.map(b=>b.target));
  const available=this.graph.stops.filter(k=>!taken.has(k)&&this.canPeek(a,k)&&canCare(this,k));
  const weights=available.map(key=>{
   const kind=this.activity(key),recent=a.history.indexOf(kind);
   const total=kind==='peer'?available.filter(k=>this.activity(k)===kind).length:1;
   const pair=(kind==='game'&&(taken.has('arcade')||taken.has('arcade2')))||(key==='tea'&&taken.has('coffee'))||(key==='coffee'&&taken.has('tea'));
   const base=(kind==='pet'?3.85:kind==='play'?2.07:kind==='feed'?1.44:1)*(kind===tastes[a.p.role]?2.24:1)*(pair?2.73:1)*(kind==='peer'?2.56/total:1);
   return {key,score:-Math.log(Math.max(.00001,this.random()))/(base*(recent===0?.001:recent===1?.23:1))};
  });
  return weights.sort((a,b)=>a.score-b.score).map(x=>x.key);
 }
 assign(reduce){
  const now=this.clock;
  const current=this.cast.find(a=>a.target==='visit');
  if(current&&current.node==='visit'&&!current.route.length&&now-current.arrived>14){
   for(const f of this.files)if(f.id===current.p.id)this.served.add(f.key);
  }
  const eligible=a=>a.p.canVisit&&this.files.some(f=>f.id===a.p.id&&!this.served.has(f.key));
  const doorway=this.cast.some(a=>a.node==='visit'||a.target==='visit'||a.origin==='visit'&&a.route.some(n=>n.key==='gate'));
  const visitor=current&&eligible(current)?current:doorway?null:this.cast.find(eligible);
  this.boss.p.state=this.safe&&!this.handling&&!visitor&&!doorway&&!this.files.length?'idle':'wait';
  for(const a of this.cast){
   if(a===visitor||!free(a.p)){
    const target=a===visitor?'visit':a.seat;
    this.move(a,target,true,reduce);
    a.ready=Math.max(a.ready,now+1.53);
   }else if(!this.activity(a.target)&&a.target!==a.seat)this.move(a,a.seat,true,reduce);
  }
  if(reduce||now<(this.next??0))return;
  const ready=this.cast.filter(a=>free(a.p)&&!a.route.length&&a.ready<=now);
  ready.sort((a,b)=>a.ready-b.ready);
  for(const a of ready){
   // Let a short visit finish before the host leaves the desk.
   if(this.cast.some(b=>b.target==='peer:'+a.p.id))continue;
   const choices=this.options(a);
   if(a.node!==a.seat&&(this.random()<.22||!choices.length))choices.unshift(a.seat);
   if(choices.some(target=>this.move(a,target))){
    this.next=now+this.time(.61,1.69);break;
   }
   a.ready=now+this.time(.68,1.53);
  }
 }
 tick(dt,reduce=false){
  if(!this.graph)return;
  if(reduce){this.assign(true);return}
  this.clock+=dt;
  for(const a of this.cast){
   if(advance(a,this.clock,dt,this.graph)){
    const kind=this.activity(a.node);
    if(kind){a.history.unshift(kind);a.history.length=Math.min(2,a.history.length)}
    a.ready=this.clock+(corner[kind]?corner[kind].wait+this.time(.14,1.93):this.time(...(dwell[kind]||[3.6,7.8])));
   }
   if(!a.route.length&&!this.canPeek(a,a.node))a.ready=Math.min(a.ready,this.clock+.05);
   a.wave=Math.max(0,a.wave-dt);a.peer=0;
  }
  this.assign(false);
  for(let i=0;i<this.cast.length;i++){
   const a=this.cast[i];if(!free(a.p))continue;
   for(let j=0;j<i;j++){
    const b=this.cast[j];if(!free(b.p))continue;
    if(Math.hypot(a.x-b.x,a.z-b.z)>3.12)continue;
    const coffee=a.node==='tea'&&b.node==='coffee'||b.node==='tea'&&a.node==='coffee';
    const game=a.node.startsWith('arcade')&&b.node.startsWith('arcade');
    if(!a.route.length&&!b.route.length&&(coffee||game)){
     a.peer=Math.sign(b.x-a.x);b.peer=-a.peer;
    }else if((a.route.length||b.route.length)&&this.clock>(a.cool||0)&&this.clock>(b.cool||0)){
     a.cool=b.cool=this.clock+this.time(12,29);a.wave=b.wave=1.32;
    }
   }
  }
 }
}
