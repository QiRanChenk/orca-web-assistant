import {PI,sin,cos,abs,min,max,hypot,floor,INK,flat,mix,smooth,jot,finish,shape,oval,line,limb,within} from './ink.js';
import {corner} from './corner.js';
import {bowl,playSpot} from './rooms.js';
const coats={orange:{base:'#f2a652',dark:'#d07a35',pale:'#fff2dc'},tabby:{base:'#b79a78',dark:'#6d5444',pale:'#ead9ba'},cow:{base:'#fff6e6',dark:'#463c48',pale:'#fff6e6'}};
function marks(c,name,k,x,y,rx,ry){
 if(name==='cow'){oval(c,x-rx*.45,y-ry*.35,rx*.42,ry*.6,k.dark,{line:0});oval(c,x+rx*.55,y+ry*.2,rx*.3,ry*.42,k.dark,{line:0})}
 else{for(let i=-2;i<=2;i++)line(c,[[x+rx*i*.3,y-ry],[x+rx*i*.3+.02,y-ry*.55],[x+rx*i*.27,y-ry*.2]],k.dark,name==='tabby'?.045:.032);
  if(name==='orange')oval(c,x,y+ry*.95,rx*.8,ry*.5,k.pale,{line:0})}
}
function head(c,name,k,x,y,o){
 c.save();c.translate(x,y);c.rotate(o.tilt||0);
 for(const s of [-1,1]){shape(c,[[s*.19,-.04],[s*.17,-.29],[s*.03,-.16]],name==='cow'&&s<0?k.dark:k.base,{r:.03,w:.032});line(c,[[s*.135,-.12],[s*.14,-.2]],'#ef9f91',.03)}
 oval(c,0,0,.215,.185,k.base,{w:.034});
 within(c,()=>{
  if(name==='cow'){oval(c,-.14,-.09,.15,.14,k.dark,{line:0})}
  else for(const u of [-.055,0,.055])line(c,[[u,-.19],[u*.9,-.1]],k.dark,.03);
  oval(c,.0,.1,.13,.09,k.pale,{line:0});
 });
 const calm=o.closed;
 for(const s of [-1,1])calm?line(c,[[s*.09-.035,-.005],[s*.09,.025],[s*.09+.035,-.005]],INK,.026):oval(c,s*.088,-.005,.026,.036,name==='cow'&&s<0?'#ffe08a':INK,{line:0});
 oval(c,0,.055,.022,.015,'#e57f78',{line:0});line(c,[[-.05,.078],[-.025,.1],[0,.076]],INK,.018);line(c,[[0,.076],[.025,.1],[.05,.078]],INK,.018);
 for(const s of [-1,1])line(c,[[s*.13,.06],[s*.27,.04]],'#6b4a4088',.014);
 c.restore();
}
export function drawCat(c,name,o){
 const k=coats[name],f=o.face,w=o.wag||0;
 c.save();oval(c,0,.0,.42,.14,'#5a2a3440',{line:0});c.scale(f*1.12,1.12);
 // Heads are drawn unflipped so face markings never swap sides.
 const face=(x,y,q={})=>{c.save();c.translate(x,y);c.scale(f,1);head(c,name,k,0,0,{...q,tilt:(q.tilt||0)*f});c.restore()};
 const tail=(pts)=>limb(c,pts,k.dark,.075),leg=(x,to=x,y=-.02)=>limb(c,[[x,-.2],[(x+to)/2,-.1],[to,y]],k.base,.085);
 if(o.pose==='sleep'||o.pose==='loaf'){
  const b=o.breath*.012;
  if(o.pose==='loaf')tail([[-.3,-.08],[-.42,-.02],[-.24,.0]]);
  oval(c,-.02,-.17-b,.36,.19+b,k.base);within(c,()=>marks(c,name,k,-.05,-.17,.36,.19));
  if(o.pose==='sleep'){face(.2,-.13-b,{closed:true,tilt:.22});tail([[-.33,-.12],[-.2,.05],[.08,.03]])}
  else face(.22,-.33,{closed:o.closed});
  if(o.pose==='sleep')for(let i=0;i<2;i++){c.save();c.scale(f,1);const x=.34*f+.13*i,y=-.46-.16*i-o.breath*.03,s=.05+.02*i;line(c,[[x-s,y-s],[x+s,y-s]],'#fff3d6',.026);line(c,[[x+s,y-s],[x-s,y+s]],'#fff3d6',.026);line(c,[[x-s,y+s],[x+s,y+s]],'#fff3d6',.026);c.restore()}
 }else if(o.pose==='sit'||o.pose==='bat'){
  tail([[-.16,-.04],[-.42,-.02],[-.46,-.2-w*.08]]);
  shape(c,[[-.25,.0],[-.24,-.24],[-.03,-.47],[.16,-.4],[.21,.0]],k.base,{r:.12});within(c,()=>{marks(c,name,k,-.1,-.22,.17,.2);oval(c,.15,-.16,.08,.16,k.pale,{line:0})});
  const p=o.paw||0;limb(c,[[.08,-.22],[.1,-.1],[.09,-.01]],k.pale,.075);limb(c,[[.15,-.24],[.2+.12*p,-.14-.14*p],[.17+.27*p,-.01-.13*p]],k.pale,.075);
  face(.09,-.6,{closed:o.closed,tilt:o.pose==='bat'?.1:.02*w});
 }else{
  const st=o.pose==='stretch',eat=o.pose==='eat',pet=o.pose==='petted',s=o.pose==='walk'?sin(o.phase)*.11:0;
  tail([[-.3,-.34],[-.48,-.42],[-.46-.05*w,-.7]]);
  leg(-.22,-.22+s);leg(-.13,-.13-s);if(st){limb(c,[[.2,-.16],[.36,-.05],[.5,-.02]],k.base,.085)}else{leg(.2,.2-s);leg(.27,.27+s)}
  c.save();c.translate(0,st?-.27:-.31-(pet?.03*o.breath:0));c.rotate(st?.24:eat?.1:pet?-.06:0);oval(c,0,0,.36,.18,k.base);within(c,()=>marks(c,name,k,0,0,.36,.18));c.restore();
  if(eat)face(.46,-.18-.04*o.breath,{closed:true,tilt:.35});else if(st)face(.42,-.2,{closed:true,tilt:.1});else face(.36,-.52-(pet?.04:0),{closed:o.closed||pet,tilt:pet?-.16:.0});
 }
 c.restore();
}
const west=-PI/2;
// Timings and walking lines follow the archived 196 room; only drawing differs.
export class PetRoom{
 constructor(random=Math.random){
  this.dinner=-100;this.hit=-10;this.spin=random()*3.5;this.playTime=random()*2;this.food=0;this.care=null;this.time=0;
  const make=(name,x,z,y,pose,yaw)=>({name,x,z,y,pose,yaw,phase:0,face:sin(yaw)>=0?1:-1,wake:0});
  this.orange=make('orange',19.134,8.243,.035,'sit',-.778);this.tabby=make('tabby',19.053,11.882,0,'bat',west);this.cow=make('cow',18.63,6.536,.2,'sleep',.956);
  this.all=[this.orange,this.tabby,this.cow];this.toy={x:playSpot.x,z:playSpot.z,y:.08};
 }
 go(cat,x,z,yaw,pace,dt,y,pose){
  const dx=x-cat.x,dz=z-cat.z,d=hypot(dx,dz);
  if(d>.003){
   if(dt<=0)return;
   // Rise before the first stride.
   if(cat.pose==='sleep'||cat.pose==='loaf'){cat.wake+=dt;if(cat.wake<.4)return}
   cat.wake=0;cat.pose='walk';const u=min(1,pace*dt/d);cat.x+=dx*u;cat.z+=dz*u;cat.phase+=pace*dt*13;
   if(abs(dx)>.05)cat.face=dx>0?1:-1;
  }else{cat.pose=pose;cat.face=sin(yaw)>=0?1:-1}
  cat.y=y;
 }
 update(floor,dt,reduce){
  const {orange,tabby,cow}=this,t=this.time=floor.clock;if(reduce)dt=0;
  const actor=floor.cast.find(a=>corner[a.target]&&!a.retry&&a.p.state==='idle'&&!a.p.pending&&!a.p.concurrent);
  const active=actor&&!actor.route.length&&actor.node===actor.target?actor:null,age=active?t-active.arrived:0,kind=active?.node,room=actor?.target;
  if(kind==='feed'&&age>=2.09&&this.dinner<t-age)this.dinner=t-age+2.09;
  const since=t-this.dinner,dinner=since>=0&&since<8.55;
  this.food=dinner?smooth(since/.93)*(1-smooth((since-5.5)/3.05)):0;
  if(dinner&&since>.61)this.go(orange,bowl.x+.5,bowl.z,west,1.06,dt,0,'eat');
  else if(kind==='pet')this.go(orange,18.5+.12*smooth((age-2.325)/.85),8.332,west,.875,dt,.03,'petted');
  else{const v=(t+this.spin)%23.7,here=v>7.37&&v<15.7;this.go(orange,here?18.465:19.089,here?8.187:8.411,west,.702,dt,.03,v<5.18||here?'sit':'idle')}
  const n=(t+this.spin)%43.6;cow.pose=n<18.16?'sleep':n<23.06?'stretch':n<27.67?'idle':n<35.71?'loaf':'sleep';cow.face=cow.pose==='sleep'?1:-1;
  const chase=(t+this.playTime)%19.55,back=room==='play'||chase<6.27||chase>12.1,rest=room!=='play'&&chase>14.77;
  this.go(tabby,back?19.053:18.016,playSpot.z,west,1.143,dt,0,rest?'sit':'bat');
  const beat=t%1.05,kick=tabby.pose==='bat'&&beat<.45&&!reduce?sin(beat/.45*PI)**2:0;tabby.paw=tabby.pose==='bat'&&!reduce?smooth(beat<.45?beat*4:1.6-beat*2):0;
  const slide=back?max(0,19.053-tabby.x-1.36*dt):1.037*smooth((chase-6.27)/.531);
  this.toy={x:playSpot.x-slide-.176*kick,z:playSpot.z+.1*kick,y:.08+.06*kick};
  this.care=null;if(!active)return;
  const u=reduce?4:age,bend=smooth((u-.197)/.745)*(1-smooth((u-corner[kind].wait+.823)/.714));
  const care=this.care={actor:active,kind,bend,contact:smooth((u-.363)/.578)*bend};
  if(kind==='pet'){const f=.5-.5*cos((u-3.27)*3.2);care.hand=[orange.x-.26+.3*f,orange.z+.03,.86-.1*f]}
  if(kind==='feed'){
   const pour=smooth((u-1.384)/.671)*(1-smooth((u-3.05)/.614)),reach=smooth((u-.54)/.769)*(1-smooth((u-3.3)/.8));
   care.hand=[17.95+.16*reach,10.09,1.0-.22*reach];care.scoop=u>.43&&u<4.12;care.pour=pour;
  }
  if(kind==='play'){
   const r=sin(u*3.426),s=.146*sin(u*4.49);care.hand=[18.0+r*.09,11.914,.95+.12*r];care.wand=true;
   care.tip=flat(18.5+r*.1,11.92+s,1.12+.2*r);care.toy=flat(this.toy.x,this.toy.z,this.toy.y);
  }
 }
 // Quantized appearance: a cat that has not visibly changed is not redrawn.
 look(cat,reduce){
  const t=reduce?0:this.time,o={pose:cat.pose,face:cat.face,phase:cat.phase,breath:reduce?0:floor(t*1.3)%2,wag:reduce?0:floor(3*sin(floor(t*2)/2*1.5))/3,closed:(floor(t*2)%11)===0&&!reduce,paw:floor((cat.paw||0)*3)/3};
  if(o.pose==='sleep'||o.pose==='loaf')o.wag=0;if(o.pose==='eat'||o.pose==='petted')o.breath=reduce?0:floor(t*3)%2;return o;
 }
}
