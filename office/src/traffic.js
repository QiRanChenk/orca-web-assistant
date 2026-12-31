// Time reservations for narrow doorways. A route is a polyline in (x,z,t).
// Check closest approach continuously, including head-on travel between frames.
const gap=1.235;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=(a,t,key=a.key)=>({x:a.x,z:a.z,t,key});
function collision(p,q){
 for(let i=0,j=0;i<p.length&&j<q.length;){
  const a=p[i],b=q[j],c=p[i+1],d=q[j+1];
  const endA=c?.t??Infinity,endB=d?.t??Infinity;
  const t=Math.max(a.t,b.t),end=Math.min(endA,endB);
  if(t<=end){
   const ax=c?(c.x-a.x)/(endA-a.t):0,az=c?(c.z-a.z)/(endA-a.t):0;
   const bx=d?(d.x-b.x)/(endB-b.t):0,bz=d?(d.z-b.z)/(endB-b.t):0;
   const dx=a.x-b.x+ax*(t-a.t)-bx*(t-b.t),dz=a.z-b.z+az*(t-a.t)-bz*(t-b.t);
   const x=ax-bx,z=az-bz,u=Math.max(0,Math.min(end-t,-(dx*x+dz*z)/(x*x+z*z||1)));
   if((dx+x*u)**2+(dz+z*u)**2<gap*gap)return true;
  }
  if(endA<=endB)i++;
  if(endB<=endA)j++;
 }
 return false;
}
function trace(a,t){return [point(a,t,a.node),...a.route]}
export function reserve(floor,a,target,speed,urgent){
 if(a.target===target&&!a.retry)return true;
 const {graph:g,clock:t}=floor,others=floor.cast.filter(b=>b!==a).map(b=>trace(b,t));
 const at=point(a,t,a.node),present=[at];
 const choices=[];
 const add=(prefix,from)=>{
  const keys=[from,...g.path(from,target)];
  let prev=prefix.at(-1),travel=prev.t;
  const route=[];
  for(const k of keys){
   const b=g.nodes.get(k),len=distance(prev,b);
   if(len>.000001)route.push(point(b,travel+=len/speed));
   prev=b;
  }
  choices.push({prefix,route,travel});
 };
 add(present,a.node);
 if(a.route.length){
  const next=a.route.find(p=>p.key!==a.node);
  if(next)add(present,next.key);
  // A turn on a single-file segment may be unsafe. Preserve only the
  // already-reserved prefix needed to reach the next safe turning point.
  const prefix=[at];
  for(const v of a.route){
   prefix.push(v);
   if(v.key!==a.node)add([...prefix],v.key);
  }
 }
 const stand=a.route.length?0:a.sit?.435:.265;
 const end=Math.max(t,...others.map(q=>q.at(-1).t));
 let best,arrival=Infinity;
 for(const {prefix,route,travel} of choices.sort((a,b)=>a.travel-b.travel)){
  if(travel>=arrival)continue;
  const last=prefix.at(-1),max=urgent?end+1.24-last.t:1.08;
  for(let wait=prefix.length===1?stand:0;wait<=Math.max(max,.5)&&travel+wait<arrival;wait+=.175){
   const path=prefix.slice();
   if(wait>0)path.push(point(last,last.t+wait));
   for(const n of route)path.push(point(n,n.t+wait));
   if(others.some(q=>collision(path,q)))continue;
   best=path.slice(1);arrival=travel+wait;break;
  }
 }
 if(!best)return false;
 if(!best.length)best=[point(at,t+.001,target)];
 a.route=best;a.target=target;a.retry=false;
 return true;
}
const turn=(angle,to,dt)=>angle+Math.atan2(Math.sin(to-angle),Math.cos(to-angle))*(1-Math.exp(-dt*10));
const approach=(v,goal,d)=>v+Math.max(-d,Math.min(d,goal-v));
export function advance(a,t,dt,g){
 const beforeX=a.x,beforeZ=a.z;
 const idle=a.route.length===0;
 const seated=a.node===a.seat||a.node==='tea';
 const first=a.route[0],leaving=first&&first.key===a.node&&first.t-t>.435;
 a.sit=approach(a.sit,+((idle||leaving)&&seated),dt*2.47);
 const next=a.route.find(k=>k.key!==a.node);
 if(next&&!leaving)a.angle=turn(a.angle,Math.atan2(next.x-a.x,next.z-a.z),dt*(1-a.sit));
 let time=t-dt;
 while(a.route.length){
  const n=a.route[0];
  if(n.t>t){
   const f=Math.max(0,Math.min(1,(t-time)/(n.t-time)));
   a.x+=(n.x-a.x)*f;a.z+=(n.z-a.z)*f;break;
  }
  a.x=n.x;a.z=n.z;a.node=n.key;time=n.t;a.route.shift();
 }
 const travel=Math.hypot(a.x-beforeX,a.z-beforeZ);
 a.phase+=travel*4.62;a.stride=approach(a.stride,travel>.001?1:0,dt*6);
 if(a.route.length)return false;
 if(!idle)a.arrived=t;
 a.angle=turn(a.angle,g.nodes.get(a.node).angle,dt);
 return !idle;
}
