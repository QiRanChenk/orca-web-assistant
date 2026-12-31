import {ground,furnish,bowl} from './rooms.js';
import {figure,pose,crewPose,signature} from './folk.js';
import {PetRoom,drawCat} from './cats.js';
import {folder,chairSeat,chairBack,screen,displays,tableTop,monitor} from './props.js';
import {KZ,KY,INK,PI,sin,cos,abs,min,max,hypot,floor,round,clamp,mix,smooth,flat,oval,line,glow,rect,shape,fade} from './ink.js';
import {Floor,layout,deskAt,width as W} from './state.js';
const BACK='#2a1d29',TOP=-3.98;
// 每个工位旁最多画三名组员，其余人数写在工位牌和名单里。
export const CREW=3,crewAt=(d,side,n)=>[[side*1.62,1.14],[-side*1.58,1.2],[side*.98,1.42]][n].map((v,i)=>v+(i?d.d:d.x));
const apart=(a,b)=>abs(Math.atan2(sin(a-b),cos(a-b)));
const still6=t=>floor(t*6)/6;
const turn=(a,b,u)=>a+Math.atan2(sin(b-a),cos(b-a))*u;
export function paper(canvas){return canvas.getContext('2d',{alpha:false})}
// Painter with one visible sheet. Ground is cached once per view, furniture is
// stamped only when somebody walks past it, and each frame repairs just the
// rectangles whose contents changed.
class Sheet{
 constructor(canvas,ctx){this.canvas=canvas;this.ctx=ctx;this.base=null;this.stamps=new Map();this.seen=new Map();this.w=this.h=1;this.dpr=1;this.stats={full:0,part:0,pixels:0}}
 size(w,h,dpr){this.w=w;this.h=h;this.dpr=dpr;const a=max(1,round(w*dpr)),b=max(1,round(h*dpr));if(this.canvas.width!==a||this.canvas.height!==b){this.canvas.width=a;this.canvas.height=b}this.drop()}
 drop(){for(const s of this.stamps.values())if(s)s.canvas.width=s.canvas.height=0;this.stamps.clear();if(this.base)this.base.width=this.base.height=0;this.base=null;this.seen.clear()}
 matrix(v){const s=v.scale*this.dpr;return [s,0,0,s,-v.x*s,-v.y*s]}
 pixels([a,b,c,d]){const m=this.m;return [max(0,floor(a*m[0]+m[4])-1),max(0,floor(b*m[0]+m[5])-1),min(this.canvas.width,Math.ceil(c*m[0]+m[4])+1),min(this.canvas.height,Math.ceil(d*m[0]+m[5])+1)]}
 back(c,v,dims){
  c.setTransform(1,0,0,1,0,0);c.fillStyle=BACK;c.fillRect(0,0,this.canvas.width,this.canvas.height);
  c.setTransform(...this.m);ground(c,dims);
 }
 full(v,dims,list,settled){
  this.drop();this.m=this.matrix(v);const c=this.ctx;
  if(settled){
   const b=this.base=document.createElement('canvas');b.width=this.canvas.width;b.height=this.canvas.height;this.back(b.getContext('2d',{alpha:false}),v,dims);
   c.setTransform(1,0,0,1,0,0);c.drawImage(b,0,0);
  }else this.back(c,v,dims);
  c.setTransform(...this.m);
  for(const s of list){const b=this.pixels(s.box);if(b[2]>b[0]&&b[3]>b[1])s.draw(c);if(settled&&s.sig!==undefined)this.seen.set(s.id,[s.sig,b])}
  this.stats.full++;this.stats.pixels+=this.canvas.width*this.canvas.height;
 }
 stamp(s){
  let v=this.stamps.get(s);if(v!==undefined)return v;
  const b=this.pixels(s.box);if(b[2]<=b[0]||b[3]<=b[1]){this.stamps.set(s,null);return null}
  const canvas=document.createElement('canvas');canvas.width=b[2]-b[0];canvas.height=b[3]-b[1];const c=canvas.getContext('2d'),m=this.m;
  c.setTransform(m[0],0,0,m[3],m[4]-b[0],m[5]-b[1]);s.draw(c);v={canvas,b};this.stamps.set(s,v);return v;
 }
 part(list){
  const dirty=[],live=new Set();
  const hit=(a,b)=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3];
  const add=r=>{
   if(r[2]<=r[0]||r[3]<=r[1])return;
   for(let i=0;i<dirty.length;i++)if(hit(dirty[i],r)){const q=dirty.splice(i,1)[0];return add([min(q[0],r[0]),min(q[1],r[1]),max(q[2],r[2]),max(q[3],r[3])])}
   dirty.push(r);
  };
  for(const s of list){
   if(s.sig===undefined)continue;live.add(s.id);const old=this.seen.get(s.id);s.px=this.pixels(s.box);
   if(old&&old[0]===s.sig)continue;
   if(old)add(old[1]);add(s.px);this.seen.set(s.id,[s.sig,s.px]);
  }
  for(const [id,old] of this.seen)if(!live.has(id)){add(old[1]);this.seen.delete(id)}
  if(!dirty.length)return 0;
  const c=this.ctx;
  for(const r of dirty){
   const w=r[2]-r[0],h=r[3]-r[1];
   c.setTransform(1,0,0,1,0,0);c.save();c.beginPath();c.rect(r[0],r[1],w,h);c.clip();
   c.drawImage(this.base,r[0],r[1],w,h,r[0],r[1],w,h);
   for(const s of list){
    if(s.sig===undefined){const v=this.stamp(s);if(v&&hit(v.b,r)){c.setTransform(1,0,0,1,0,0);c.drawImage(v.canvas,v.b[0],v.b[1])}}
    else if(hit(s.px,r)){c.setTransform(...this.m);s.draw(c)}
   }
   c.restore();this.stats.pixels+=w*h;
  }
  this.stats.part++;return dirty.length;
 }
}
export class World{
 constructor(canvas,project,context,handling){
  this.handling=handling;this.project=project;this.sheet=new Sheet(canvas,context);
  this.floor=new Floor();this.parts=new Map();this.pets=new PetRoom();
  this.t=0;this.width=this.height=1;this.pin=this.follow=null;
  // x and y are the page point at the canvas' top left corner. A shorter
  // canvas therefore only reveals less: nothing on the page shifts.
  this.view={x:0,y:TOP,scale:0};this.goal={...this.view};this.moved=true;this.fps=6;
 }
 populate(data,reduce=false){
  const hash=JSON.stringify(data.people.map(p=>[p.id,p.role,p.slot]));
  this.data=data;this.floor.handling=this.handling();this.floor.update(data,reduce);
  if(hash!==this.hash){
   this.hash=hash;this.dims=layout(data.people);this.parts.clear();this.turns=new Map();
   for(const p of data.people){const [x,d]=deskAt(p.slot);this.parts.set(p.id,{id:p.id,role:p.role,x,d,park:0})}
   this.fixed=furnish(this.dims,data.people);this.moved=true;
   if(!this.view.scale)this.fit();else this.settle();
   if(!this.parts.has(this.pin||this.follow))this.pin=this.follow=null;
  }
  this.tray=null;this.draw(0,reduce);
 }
 // The scale is chosen once for a page width. Selection, data, the soft
 // keyboard and a longer list may resize the canvas but never the picture.
 resize(w,h,refit=false,dpr=window.devicePixelRatio||1){
  if(!w||!h||w===this.width&&h===this.height&&dpr===this.ratio&&!refit)return false;
  const wide=w!==this.width;this.width=w;this.height=h;this.ratio=dpr;
  this.sheet.size(w,h,min(dpr,2,Math.sqrt((w<760?1100000:3200000)/(w*h))));this.moved=true;
  if(this.dims&&(wide||refit||!this.view.scale))this.fit();
  return true;
 }
 get portrait(){return this.width<645}
 get bottom(){return this.dims.front*KZ+.32}
 // Every desk first: all three columns across a narrow page, the whole office
 // on a wide one. Below a readable size the page overflows and can be dragged.
 fit(){
  const tall=this.bottom-TOP,w=this.width,h=this.height;
  const s=this.portrait?w/13.42:max(27,this.dims.rows>2?w/(W+1)*.7:0,min((w-10)/(W+.4),(h-10)/tall)),room=w/s,high=h/s;
  this.view={scale:s,x:this.portrait?-.05:room>=W+.4?(W-room)/2:-.2,y:high>=tall?TOP-(high-tall)*(this.portrait?.35:.5):TOP-.05};
  this.start={...this.view};this.goal={...this.view};this.moved=true;
 }
 limits(){
  const s=this.view.scale,a=this.start,axis=(low,high,size,home)=>size>=high-low?[home,home]:[min(low,home),max(high-size,home)];
  return {x:axis(-.3,W+.3,this.width/s,a.x),y:axis(TOP-.05,this.bottom+.1,this.height/s,a.y)};
 }
 settle(){const l=this.limits(),g=this.goal;for(const k of ['x','y'])g[k]=clamp(g[k],...l[k]);if(g.x!==this.view.x||g.y!==this.view.y){Object.assign(this.view,g);this.moved=true}}
 reset(){if(this.start){this.view={...this.start};this.goal={...this.start};this.moved=true}}
 // The only camera movement there is: the user's own drag, wheel or arrow keys.
 pan(dx,dy){
  const v=this.view,g=this.goal,l=this.limits(),x=clamp(v.x-dx/v.scale,...l.x),y=clamp(v.y-dy/v.scale,...l.y);
  if(x===v.x&&y===v.y)return false;
  g.x=v.x=x;g.y=v.y=y;this.moved=true;return true;
 }
 // Selection is only a mark on the page.
 focus(id,fixed){if(!this.parts.has(id))return;this.pin=fixed?id:null;this.follow=fixed?null:id}
 release(){this.pin=this.follow=null}
 pt(x,y,z){const [a,b]=flat(x,z,y);return this.dot(a,b)}
 dot(a,b){const v=this.view;return [(a-v.x)*v.scale,(b-v.y)*v.scale]}
 at(px,py){const v=this.view;return [px/v.scale+v.x,py/v.scale+v.y]}
 // Flat picking in the drawn order. The desk belongs to its owner; the person
 // beside it stays that person. The host and the cats never become a target.
 personAt(px,py){
  const [x,y]=this.at(px,py),list=[],touch=min(.42,7/this.view.scale);
  for(const a of this.floor.cast){
   const [ax,ay]=flat(a.x,a.z),drop=this.pets.care?.actor===a?.3*this.pets.care.bend:0,cy=ay-1.42+drop;
   if(hypot(x-ax,y-cy)<.6+touch*.4||abs(x-ax)<.44+touch*.3&&y>cy&&y<ay+.12+touch*.3)list.push([a.z+.02,a.p.role==='host'?{passive:true}:{id:a.p.id,desk:false}]);
  }
  for(const cat of this.pets.all){const [ax,ay]=flat(cat.x,cat.z,cat.y);if(abs(x-ax)<.45&&y>ay-.85&&y<ay+.1)list.push([cat.z,{passive:true}])}
  for(const d of this.parts.values()){
   const [ax,ay]=flat(d.x,d.d);
   if(abs(x-ax)<1.95&&y>ay-1.62&&y<ay+.62||abs(x-ax)<1.35&&y>ay-2.35&&y<=ay-1.6)list.push([d.d+.88,{id:d.id,desk:true}]);
   const n=this.floor.graph.nodes.get('seat'+d.id),[cx,cy]=flat(n.x,n.z);if(abs(x-cx)<.6&&y>cy-1.35&&y<cy+.2)list.push([n.z,{id:d.id,desk:true}]);
   const crew=this.floor.actors.get(d.id).p.crew.length,side=n.x>d.x?-1:1;
   for(let i=0;i<min(crew,CREW);i++){const [wx,wz]=crewAt(d,side,i),[ex,ey]=flat(wx,wz);if(abs(x-ex)<.4&&y>ey-1.25&&y<ey+.12)list.push([wz,{id:d.id,desk:true}])}
  }
  return list.sort((a,b)=>b[0]-a[0])[0]?.[1];
 }
 folders(){
  if(this.tray)return this.tray;
  const files=this.data.files,step=min(.17,.5/max(1,files.length-1)),[x,y]=flat(19.12,4.3,1.55),list=[];
  // Newest sits lowest and in front, exactly like the inbox order.
  for(let i=0;i<files.length;i++)list.push({x:x+(i%2?.03:-.03),y:y-.06-(files.length-1-i)*step,i});
  return this.tray={x,y,list};
 }
 fileAt(px,py){
  const [x,y]=this.at(px,py),{list}=this.folders(),grow=7/this.view.scale;
  for(let n=list.length-1;n>=0;n--){const f=list[n];if(abs(x-f.x)<.48+grow*.6&&y>f.y-.46-(n?0:grow)&&y<f.y-(n===list.length-1?.09:-.02))return this.data.files[f.i]}
 }
 trayAt(px,py){const [x,y]=this.at(px,py),t=this.folders(),g=8/this.view.scale;return abs(x-t.x)<.74+g&&y<t.y+.32+g&&y>t.y-.95-g}
 sprites(dt,reduce){
  const f=this.floor,t=reduce?0:this.t,out=this.fixed.slice(),selected=this.pin||this.follow;
  const push=(id,z,x,y,box,sig,draw)=>out.push({id,z,sig,box:[x+box[0],y+box[1],x+box[2],y+box[3]],draw:c=>{c.save();c.translate(x,y);draw(c);c.restore()}});
  for(const a of f.cast){
   const host=a===f.boss,still=!a.route.length&&!reduce,o=pose(a,still?floor(t*6)/6:t,reduce,still?floor((f.clock-a.arrived)*8)/8:f.clock-a.arrived,this.pets),key=host?'host':a.p.id;
   // Hold the last heading and ease into a new one.
   const old=this.turns.get(key);if(old&&!reduce&&dt){const u=1-Math.exp(-dt*11),gap=o.look-o.yaw;if(apart(o.yaw,old[0])>.05)o.yaw=turn(old[0],o.yaw,u);o.look=o.yaw+gap;if(o.chair&&old[2]!==undefined&&apart(o.chairYaw,old[2])>.05)o.chairYaw=turn(old[2],o.chairYaw,u)}
   this.turns.set(key,[o.yaw,o.look,o.chairYaw]);
   if(old&&apart(old[0],o.yaw)>.05)this.turning=true;
   const [x,y]=flat(a.x,a.z),on=selected===key&&!this.pin;
   push('p'+key,a.z+.02,x,y,[-1.25,-3.15,1.35,.5],[round(x*200),round(y*200),+on,signature(o)].join(),c=>{if(on)ring(c,.72,.3);figure(c,o)});
   if(!host&&!o.chair){
    const n=f.graph.nodes.get(a.seat),near=hypot(a.x-n.x,a.z-n.z)<1.9&&a.route.length,s=n.x>this.parts.get(key).x?1:-1,[cx,cy]=flat(n.x+(near?s*.86:0),n.z+(near?.1:.02));
    push('c'+key,n.z,cx,cy,[-.95,-1.65,.95,.4],round(cx*50),c=>{chairSeat(c);chairBack(c,PI)});
   }else if(host&&!o.chair){const [cx,cy]=flat(17.645,2.55);push('chost',2.5,cx,cy,[-1.1,-2,1.1,.4],0,c=>{chairBack(c,0,true);chairSeat(c,true)})}
  }
  for(const d of this.parts.values()){
   const p=f.actors.get(d.id).p,[x,y]=flat(d.x,d.d);
   if(p.state==='work'){
    const [sx,sz,sw,sh,kind]=displays[d.role]||displays.other,n=reduce?0:floor((t+d.x)/1.1),lap=d.role==='copy';
    const X=lap?-.36:sx,[,top]=flat(0,lap?-.02:sz,tableTop),Y=top-(lap?0:.26*KY),w=lap?1.32:sw,h=lap?.62:sh*KY;
    push('s'+d.id,d.d+.885,x,y,[X-w/2-.5,Y-h-.4,X+w/2+.5,Y+.35],n%64,c=>{glow(c,X,Y-h/2,w*.72,h*.95,'#ffe9b0',.34);screen(c,X-w/2+.07,Y-h+.06,w-.14,h-.14,kind,n%64+1)});
   }
   if(p.concurrent>1)push('x'+d.id,d.d+.886,x,y,[.95,-1.95,1.95,-.6],1,c=>monitor(c,1.42,.18,.56,.6,'code',{seed:4}));
   const seat=f.graph.nodes.get('seat'+d.id),side=seat.x>d.x?-1:1;
   for(const [n,w]of p.crew.slice(0,CREW).entries()){
    const [wx,wz]=crewAt(d,side,n),[cx,cy]=flat(wx,wz),o=crewPose(w,p.role,n===1?-side:side,n,still6(t),reduce);
    push('w'+d.id+n,wz,cx,cy,[-.75,-1.95,.85,.3],w.state+signature(o),c=>{c.scale(.62,.62);figure(c,o)});
   }
   if(this.pin===d.id)push('r'+d.id,d.d+.2,x,y,[-2.4,-.4,2.4,1.7],1,c=>{c.translate(0,.62);ring(c,2.15,.78)});
  }
  for(const cat of this.pets.all){
   const o=this.pets.look(cat,reduce),[x,y]=flat(cat.x,cat.z,cat.y);
   push('k'+cat.name,cat.z,x,y,[-.85,-1.1,.85,.25],[round(x*150),round(y*150),...Object.values(o).map(v=>typeof v==='number'?round(v*20):v)].join(),c=>drawCat(c,cat.name,o));
  }
  const toy=this.pets.toy,[tx,ty]=flat(toy.x,toy.z,toy.y);
  push('toy',toy.z+.01,tx,ty,[-.2,-.2,.2,.25],[round(tx*100),round(ty*100)].join(),c=>{oval(c,0,.07,.11,.04,'#5a2a3440',{line:0});oval(c,0,0,.095,.095,'#5fb0ab',{w:.028});line(c,[[-.07,-.03],[0,.02],[.07,-.03]],'#ffe3a0',.026)});
  if(this.pets.food>.02){const [x,y]=flat(bowl.x,bowl.z);push('food',bowl.z-.15,x,y,[-.3,-.3,.3,.1],round(this.pets.food*8),c=>oval(c,0,-.1,.17*Math.sqrt(this.pets.food),.07*Math.sqrt(this.pets.food),'#c98042',{w:.02}))}
  const q=this.folders(),hot=q.list.length;
  push('tray',4.193+.96,q.x,q.y,[-.85,-1.5,.85,.5],hot+':'+this.data.files.map(f=>f.key).join(),c=>{
   fade(c,0,.05,.86,.32,.4);rect(c,-.62,-.5,1.24,.4,'#8a5038',{r:.04});
   for(const f of q.list){c.save();c.translate(f.x-q.x,f.y-q.y);folder(c,f.i,hot);c.restore()}
   shape(c,[[-.68,-.16],[.68,-.16],[.64,.2],[-.64,.2]],'#c98850',{r:.04});rect(c,-.22,-.04,.44,.13,'#ffe2a8',{r:.03,w:.028});
  });
  const s=reduce?0:floor(t*3)%6,[vx,vy]=flat(17.44,this.dims.rooms+2.76,1.18);
  if(!reduce)push('steam',this.dims.rooms+3.01,vx,vy,[-.25,-.65,.25,.1],s,c=>{for(let i=0;i<2;i++){const u=((s+i*3)%6)/6,y=-u*.36;line(c,[[-.03+i*.08,y],[.04+i*.08,y-.08],[-.02+i*.08,y-.17]],'#fff3d6'+['30','80','a0','80','50','20'][(s+i*3)%6],.034)}});
  return out.sort((a,b)=>a.z-b.z);
 }
 draw(dt,reduce=false){
  if(!this.dims)return;
  const f=this.floor,v=this.view,selected=this.pin||this.follow;
  f.watch=selected;f.handling=this.handling();if(!reduce)this.t+=dt;f.tick(dt,reduce);
  for(const a of f.cast)a.age=f.clock-a.arrived;
  this.pets.update(f,dt,reduce);
  this.turning=false;const list=this.sprites(dt,reduce),changed=this.moved;
  if(this.moved||!this.sheet.base){this.sheet.full(v,this.dims,list,!this.dragging);this.moved=false}
  else this.sheet.part(list);
  // People in motion get film cadence, a lone cat half of it, seated work and
  // hobbies a hand-drawn six per second. Unchanged pictures are never repainted.
  this.fps=f.cast.some(a=>a.route.length)||this.turning?20:this.pets.care||this.pets.all.some(c=>c.pose==='walk')?12:6;
  this.labels(changed);
 }
 labels(changed){
  const f=this.floor,locations=new Map();
  for(const a of f.actors.values()){
   const d=this.parts.get(a.p.id),[x,y]=flat(a.x,a.z),[sx,sy]=flat(d.x,d.d);
   locations.set(a.p.id,{head:this.dot(x,y-1.42),top:this.dot(x,y-2.3),sign:this.dot(sx+(d.d>5?.1:0),sy-2.62),here:a.node===a.seat&&!a.route.length,node:a.node,walking:!!a.route.length});
  }
  const t=this.folders(),Z=this.dims.rooms*KZ;
  const bodies=[...f.cast.map(a=>{const [x,y]=flat(a.x,a.z);return [...this.dot(x,y-1.42+.3*(this.pets.care?.actor===a?this.pets.care.bend:0)),.92]}),...this.pets.all.map(c=>{const [x,y]=flat(c.x,c.z,c.y);return [...this.dot(x,y-.45),.5]})];
  this.project({locations,bodies,changed,scale:this.view.scale,w:this.width,h:this.height,tray:this.portrait?this.dot(t.x+.1,t.y+.5):this.dot(t.x+.3,min(t.y-.5,...t.list.map(f=>f.y-.46))),
   rooms:{chiefRoom:this.dot(17.6,-3.02),gym:this.dot(3.35,Z+2.72),game:this.dot(10.0,Z+2.72),tea:this.dot(16.8,Z+2.72),cats:this.dot(18.75,2.78)}});
 }
 dispose(){this.sheet.drop();this.sheet.canvas.width=this.sheet.canvas.height=1;this.parts.clear();this.floor.update({hidden:true});this.fixed=[];this.dims=null;this.data=null}
}
function ring(c,rx,ry){
 glow(c,0,0,rx*1.35,ry*1.5,'#ffe9a8',.65);oval(c,0,0,rx,ry,null,{line:'#fff6d8',w:.09});oval(c,0,0,rx,ry,null,{line:'#e98f3f',w:.045});
}
