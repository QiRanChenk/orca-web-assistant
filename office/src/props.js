import {KZ,KY,INK,LINE,PI,sin,cos,abs,min,max,floor,flat,jot,path,finish,shape,rect,oval,line,limb,within,box,strokes,glow,fade,local} from './ink.js';
export const wood={top:'#edbd7f',front:'#cf8d54',dark:'#a2643f',deep:'#7b4634',pale:'#f6d9a4'};
export const cream='#fff3da',brass='#e8b04e',teal='#4f8f8b',night='#2b2b4b';
const spines=['#4a6d8f','#b9694f','#e0a24f','#7f9a6b','#8d5d74','#5d8f90','#e9cf9f'];
export function plant(c,x,y,z,s=1,kind=0){
 local(c,x,y,z,()=>{
  const seed=x*3.7+z;
  if(!y)fade(c,.03,.02,.62,.27,.33);
  const greens=kind?['#8ba052','#6e8a45','#a7b85d']:['#5f8f5a','#7ba562','#497c55'];
  const leaves=[];
  for(let i=0;i<11;i++){
   const a=-PI/2+(i-5)*.29+jot(seed,i)*.24,l=.72+.38*(jot(seed,i,4)+.5)-.035*abs(i-5);
   leaves.push([a,l,i]);
  }
  leaves.sort((p,q)=>(p[2]*7%11)-(q[2]*7%11));
  for(const [a,l,i] of leaves){
   const ox=cos(a),oy=sin(a),bend=.16+.24*abs(ox),px=-oy,py=ox,w=.105+.03*jot(i,seed);
   const base=[ox*.05,-.4],tip=[ox*l,-.42+oy*l+bend*l],mid=[ox*l*.55+px*w,-.42+oy*l*.62+py*w],mid2=[ox*l*.55-px*w,-.42+oy*l*.62-py*w];
   c.beginPath();c.moveTo(...base);c.quadraticCurveTo(...mid,...tip);c.quadraticCurveTo(...mid2,...base);
   finish(c,greens[i%3],'#33503a',.026);
   line(c,[base,[(mid[0]+mid2[0])/2,(mid[1]+mid2[1])/2],[tip[0]*.9,tip[1]*.97+.01]],'#e9efb055',.018);
  }
  const pot=kind?['#c9794f','#a85c40']:['#f1dcb4','#d8b888'];
  shape(c,[[-.29,-.44],[.29,-.44],[.21,-.01],[-.21,-.01]],pot[0],{r:.05});
  within(c,()=>{c.fillStyle=pot[1];c.fillRect(.05,-.5,.4,.6)});
  rect(c,-.33,-.52,.66,.13,pot[0],{r:.04});
 },0,s);
}
export function books(c,x,y,z,n,s=1){
 local(c,x,y,z,()=>{
  for(let i=0;i<n;i++){
   const h=.44+.12*(jot(x*3+i,z,2)+.5),tilt=i===n-1?.16:0;
   c.save();c.translate(i*.125,0);c.rotate(-tilt);
   rect(c,-.058,-h,.116,h,spines[(i*3+abs(floor(x*5+y)))%7],{r:.016,w:.022});
   line(c,[[-.03,-h*.74],[.03,-h*.74]],'#fff0ce',.024);c.restore();
  }
 },0,s);
}
export function whale(c,x,y,z,s=1){
 local(c,x,y,z,()=>{
  c.beginPath();c.moveTo(-.78,-.42);c.quadraticCurveTo(-.62,-.3,-.56,-.2);c.quadraticCurveTo(-.2,-.5,.22,-.4);c.quadraticCurveTo(.6,-.3,.5,-.06);
  c.quadraticCurveTo(.3,.04,-.14,.01);c.quadraticCurveTo(-.5,-.02,-.62,-.17);c.quadraticCurveTo(-.82,-.16,-.94,-.27);c.quadraticCurveTo(-.8,-.31,-.78,-.42);
  finish(c,'#4d78b8',INK,.034);
  within(c,()=>oval(c,.2,.05,.42,.17,'#e9f0ee',{line:0}));
  oval(c,.29,-.2,.027,.034,INK,{line:0});line(c,[[.37,-.11],[.42,-.1],[.46,-.13]],INK,.022);
  shape(c,[[.02,-.06],[.17,-.07],[.02,.07]],'#3b62a0',{r:.03,w:.026});
 },0,s);
}
export function shelves(c,x,z,w,h,y=0){
 local(c,x,y,z,()=>{
  fade(c,.1,.16,w*.68,.34,.35);
  const n=Math.round(h/.88),step=h/n;
  box(c,0,0,0,w,h,.6,wood.deep,wood.front,{shade:0});
  for(let i=0;i<n;i++){
   const base=i*step+.05;
   rect(c,-w/2+.09,.186-(base+step-.14)*KY,w-.18,(step-.16)*KY,'#5b3230',{r:.02,w:.024});
   books(c,-w/2+.2,base,.3,max(3,floor((w-.72)/.13)),.98);
   if(i%2)plant(c,w/2-.33,base,.3,.42,1);
   else for(let j=0;j<2;j++)rect(c,w/2-.56,.186-base*KY-.13*(j+1),.38,.13,j?'#e8cfa2':teal,{r:.02,w:.024});
  }
  for(let i=0;i<=n;i++)rect(c,-w/2,.186-i*step*KY-(i?.05:.07),w,.09,wood.front,{r:.02,w:.03});
 });
}
export function lamp(c,x,y,z,s=1){
 local(c,x,y,z,()=>{
  oval(c,0,-.03,.2,.09,brass);
  line(c,[[0,-.05],[0,-.52],[.02,-.88]],INK,.095);line(c,[[0,-.05],[0,-.52],[.02,-.88]],brass,.05);
  line(c,[[.02,-.88],[.16,-1.02],[.38,-.9]],INK,.09);line(c,[[.02,-.88],[.16,-1.02],[.38,-.9]],brass,.045);
  glow(c,.52,-.55,.95,.75,'#ffd98a',.55);
  oval(c,.51,-.665,.2,.075,'#fff2bd',{w:.028});
  shape(c,[[.32,-.96],[.52,-1.02],[.75,-.68],[.27,-.63]],'#e98f3f',{r:.09});
  line(c,[[.4,-.9],[.36,-.73]],'#ffd79a',.036);
 },0,s);
}
export function mug(c,x,y,s=1,color=cream){
 c.save();c.translate(x,y);c.scale(s,s);
 oval(c,.15,-.1,.07,.068,null,{w:.04});
 rect(c,-.115,-.2,.23,.21,color,{r:.045,w:.03});oval(c,0,-.2,.115,.042,'#7a4632',{w:.026});c.restore();
}
export function monitor(c,x,z,w,h,kind,{y=1.279,lift=.26,skew=0,seed=0}={}){
 local(c,x,y,z,()=>{
  rect(c,-.2,-.05,.4,.13,'#6b6372',{r:.05,w:.03});rect(c,-.055,-lift*KY-.05,.11,lift*KY+.05,'#8d8590',{r:.01,w:.026});
  c.translate(0,-lift*KY);if(skew)c.transform(1,skew,0,1,0,0);
  const H=h*KY;rect(c,-w/2,-H,w,H,'#37303f',{r:.06});
  screen(c,-w/2+.065,-H+.06,w-.13,H-.14,kind,seed);
  oval(c,w/2-.11,-.037,.014,.014,'#ffcf6e',{line:0});
 });
}
const syntax=['#ffb870','#8fe0c5','#c3b2ff','#f3e3bd','#79bdf0'];
export function screen(c,x,y,w,h,kind,seed=0){
 c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
 const fill=(...s)=>{const g=c.createLinearGradient(0,y,0,y+h);s.forEach((v,i)=>g.addColorStop(i/(s.length-1),v));c.fillStyle=g;c.fillRect(x,y,w,h)};
 if(kind==='code'||kind==='other'){
  fill('#2c3558','#232a48');
  const rows=max(4,floor(h/.088));
  for(let i=0;i<rows;i++){
   let u=.06+.07*floor((jot(i+seed,2)+.5)*3.4);
   for(let j=0;j<3&&u<.86;j++){
    const l=.08+.22*(jot(i+seed,j,6)+.5);if(jot(i+seed,j,9)>.3)break;
    line(c,[[x+w*u,y+h*(i+.62)/rows],[x+w*min(.93,u+l),y+h*(i+.62)/rows]],syntax[floor((jot(i+seed,j,7)+.5)*5)],.028);u+=l+.05;
   }
  }
 }else if(kind==='bot'){
  fill('#27565e','#1e4050');
  for(let i=1;i<7;i++){line(c,[[x+w*i/7,y],[x+w*i/7,y+h]],'#7fd9cf2b',.012);line(c,[[x,y+h*i/7],[x+w,y+h*i/7]],'#7fd9cf2b',.012)}
  const m=x+w/2,s=h/.8;rect(c,m-.16*s,y+.14*s,.32*s,.24*s,null,{line:'#9ff2dc',w:.026,r:.08});
  rect(c,m-.12*s,y+.43*s,.24*s,.22*s,null,{line:'#9ff2dc',w:.026,r:.06});oval(c,m-.07*s,y+.26*s,.022,.03,'#9ff2dc',{line:0});oval(c,m+.07*s,y+.26*s,.022,.03,'#9ff2dc',{line:0});
  line(c,[[m-.16*s,y+.46*s],[m-.27*s,y+.6*s]],'#9ff2dc',.026);line(c,[[m+.16*s,y+.46*s],[m+.27*s,y+.6*s]],'#9ff2dc',.026);
 }else if(kind==='wave'){
  fill('#23407d','#3f6ec2','#1f2f66');
  for(let j=0;j<3;j++)line(c,Array.from({length:7},(_,i)=>[x+w*i/6,y+h*(.46+.14*j+.13*sin(i*1.4+j+seed))]),['#cfe4ff','#8fb9f5','#6a93e0'][j],.03);
 }else if(kind==='design'){
  fill('#8ecbe0','#d6ecd9','#f7e3b0');
  oval(c,x+w*.74,y+h*.27,h*.1,h*.1,'#fff1b8',{line:0});
  shape(c,[[x-.1,y+h*.74],[x+w*.22,y+h*.3],[x+w*.42,y+h*.62],[x+w*.62,y+h*.36],[x+w+.1,y+h*.76]],'#7d9bb8',{r:.05,line:0});
  shape(c,[[x-.1,y+h],[x-.1,y+h*.72],[x+w*.35,y+h*.6],[x+w*.7,y+h*.72],[x+w+.1,y+h*.62],[x+w+.1,y+h+.1]],'#7fae6d',{r:.1,line:0});
  for(let i=0;i<4;i++)shape(c,[[x+w*(.12+.23*i),y+h*.93],[x+w*(.17+.23*i),y+h*.64],[x+w*(.22+.23*i),y+h*.93]],'#4c8059',{r:.02,line:0});
 }else if(kind==='game'){
  fill('#53347c','#9d4f97','#f0956b');
  oval(c,x+w*.5,y+h*.46,h*.25,h*.25,'#ffe0a0',{line:0});
  for(const [u,s]of [[.36,.5],[.46,.66],[.56,.58],[.65,.42]])shape(c,[[x+w*u,y+h],[x+w*u,y+h*(1-s)],[x+w*(u+.04),y+h*(.9-s)],[x+w*(u+.08),y+h*(1-s)],[x+w*(u+.08),y+h]],'#3b2553',{r:.01,line:0});
  c.fillStyle='#2c1c42';c.fillRect(x,y+h*.86,w,h);
  for(let i=0;i<4;i++)oval(c,x+w*(.1+.24*i),y+h*.93,.022,.022,'#ffdf7c',{line:0});
 }else if(kind==='arc'||kind==='space'){
  fill(kind==='arc'?'#5a2d78':'#1f2b66',kind==='arc'?'#d2679e':'#4b77c8');
  for(let i=0;i<9;i++)oval(c,x+w*(jot(i,seed,1)+.5),y+h*.7*(jot(i,seed,2)+.5),.02,.02,'#fff3c4',{line:0});
  if(kind==='arc'){for(let i=0;i<4;i++)rect(c,x+w*(.08+.23*i),y+h*(.7-.1*(i%2)),w*.16,h*.09,'#ffd772',{line:0,r:.02});oval(c,x+w*(.4+.12*sin(seed)),y+h*.5,.06,.06,'#8ff0d8',{line:0})}
  else shape(c,[[x+w*(.5+.14*sin(seed)),y+h*.55],[x+w*(.6+.14*sin(seed)),y+h*.86],[x+w*(.4+.14*sin(seed)),y+h*.86]],'#ffd772',{r:.02,line:0});
 }else{
  fill('#fffaf0','#f2ead9');
  for(let i=0;i<max(4,floor(h/.1));i++)line(c,[[x+w*.12,y+.08+i*.095],[x+w*(i%4===3?.5:.86),y+.08+i*.095]],i?'#b9a78f':'#c9764c',i?.02:.032);
 }
 c.fillStyle='#ffffff17';c.beginPath();c.moveTo(x+w*.62,y);c.lineTo(x+w*.86,y);c.lineTo(x+w*.6,y+h);c.lineTo(x+w*.36,y+h);c.fill();
 c.restore();
}
function keyboard(c,x,z,w,light,turn=0){
 local(c,x,1.279,z,()=>{
  rect(c,-w/2,-.14,w,.24,light?'#d9d2cb':'#4b4353',{r:.05,w:.032});
  for(let j=0;j<3;j++)for(let i=0;i<9;i++){c.fillStyle=light?'#7d7480':(i*j%5===3?'#f0a65c':'#867c8c');c.fillRect(-w/2+.06+i*(w-.12)/9,-.105+j*.066,(w-.12)/9-.022,.042)}
 },turn*.35);
}
function pencils(c,x,z){
 local(c,x,1.279,z,()=>{
  for(let i=0;i<5;i++)line(c,[[(i-2)*.038,-.18],[(i-2)*.078,-.4-.05*(i%3)]],['#f3a13f','#4f8f8b','#d86d58','#53415a','#7fa35d'][i],.042);
  rect(c,-.115,-.24,.23,.27,'#b4694a',{r:.04,w:.032});
 });
}
function gamepad(c,x,y,s=1){
 c.save();c.translate(x,y);c.scale(s,s);
 shape(c,[[-.24,-.13],[.24,-.13],[.33,.13],[.17,.12],[.1,.03],[-.1,.03],[-.17,.12],[-.33,.13]],'#554a63',{r:.08,w:.032});
 line(c,[[-.18,-.03],[-.08,-.03]],cream,.03);line(c,[[-.13,-.07],[-.13,.01]],cream,.03);
 oval(c,.12,-.05,.022,.022,'#8fe0c5',{line:0});oval(c,.18,-.01,.022,.022,'#ffb870',{line:0});c.restore();
}
export {gamepad};
function minibot(c,x,z){
 local(c,x,1.279,z,()=>{
  fade(c,0,0,.3,.12,.3);
  rect(c,-.12,-.32,.24,.29,cream,{r:.09,w:.032});limb(c,[[-.13,-.22],[-.2,-.12]],cream,.06);limb(c,[[.13,-.22],[.2,-.12]],cream,.06);
  rect(c,-.21,-.62,.42,.33,cream,{r:.13,w:.034});rect(c,-.15,-.56,.3,.2,'#3a3346',{r:.08,w:0});
  oval(c,-.06,-.46,.022,.036,'#8ff0e2',{line:0});oval(c,.06,-.46,.022,.036,'#8ff0e2',{line:0});
  line(c,[[0,-.62],[.03,-.72]],INK,.03);oval(c,.03,-.74,.035,.035,'#ffb870',{w:.024});
 });
}
export const displays={robot:[-.735,-.421,1.356,.933,'code'],code:[-.292,-.488,1.761,.995,'code'],chief:[0,-.538,1.144,.865,'wave'],
 design:[.241,-.481,2.09,1.022,'design'],game:[.134,-.466,2.194,1.058,'game'],copy:[-.204,-.2,1.32,.76,'paper'],other:[0,-.424,1.837,1.021,'other']};
export const tableTop=1.279;
export function desk(c,role){
 fade(c,.06,.55,2.35,.66,.42);
 // Knee space and two drawer pedestals, then one warm slab.
 rect(c,-1.7,-.42,3.4,.62,'#6f3f33',{r:.02,w:.03});
 for(const s of [-1,1]){
  box(c,s*1.482,0,0,.74,1.13,1.5,wood.front,null);
  for(let i=0;i<3;i++){
   const y=.37-.27*i-.02;rect(c,s*1.482-.31,y-.2,.62,.22,i===2?'#e5a668':'#d99a5c',{r:.03,w:.026});
   line(c,[[s*1.482-.09,y-.09],[s*1.482+.09,y-.09]],INK,.042);
  }
 }
 box(c,0,1.13,0,3.83,.15,1.784,wood.front,wood.top,{grain:9});
 const on=(x,z)=>flat(x,z,tableTop);
 glow(c,...on(-.95,.35),1.35,.6,'#fff0b0',.62);
 lamp(c,-1.6,tableTop,role==='code'?-.1:.1,1);
 if(role==='robot'){
  monitor(c,-.6,-.45,1.33,.93,'code',{skew:.03});monitor(c,.83,-.47,1.33,.94,'bot',{skew:-.03});
  shape(c,[on(.02,.12),on(1.28,.12),on(1.34,.82),on(-.04,.82)],'#3f8078',{r:.05,w:.032});minibot(c,.98,.46);
  line(c,[on(1.2,.7),on(1.24,.3)],'#ffc25c',.055);keyboard(c,-.86,.55,.76,false);pencils(c,1.66,.2);
 }else if(role==='code'){
  monitor(c,-.31,-.5,1.72,.98,'code');monitor(c,1.06,-.36,.7,1.25,'code',{skew:-.05,seed:9});
  for(let i=0;i<2;i++)local(c,1.16+i*.3,tableTop,.5,()=>{rect(c,-.1,-.36,.2,.36,'#3b3442',{r:.045,w:.03});screen(c,-.075,-.33,.15,.3,i?'paper':'wave')},.06);
  keyboard(c,.52,.62,.94,false);mug(c,...on(-1.1,.6),1);books(c,-1.72,tableTop,-.6,3,.8);pencils(c,1.66,-.35);
 }else if(role==='chief'){
  for(const j of [-1,1])monitor(c,j*1.12,-.36,1.05,.84,'wave',{skew:-.06*j,seed:j*2});monitor(c,0,-.55,1.14,.87,'wave');
  keyboard(c,-.55,.62,.86,false);mug(c,...on(1.2,.6),1);
 }else if(role==='design'){
  monitor(c,.24,-.5,2.02,1.02,'design');
  shape(c,[on(.5,.22),on(1.36,.12),on(1.46,.76),on(.6,.86)],'#4b4353',{r:.06});
  c.save();shape(c,[on(.6,.27),on(1.28,.19),on(1.36,.69),on(.68,.78)],'#b9e0d6',{r:.02,w:.02});within(c,()=>{oval(c,1.02,-.68,.3,.12,'#f3b764',{line:0});oval(c,.86,-.62,.26,.1,'#6aa58c',{line:0})});c.restore();
  for(let i=0;i<5;i++){c.save();c.translate(...on(-.72,.66));c.rotate(-.7+i*.24);rect(c,-.05,-.36,.1,.34,['#4c79b5','#7fcfc6','#ffdf79','#ef9b4b','#db7c9a'][i],{r:.02,w:.022});c.restore()}
  rect(c,-1.42,-.86,.5,.24,cream,{r:.02,w:.028});pencils(c,1.62,-.35);
 }else if(role==='game'){
  monitor(c,.13,-.49,2.1,1.05,'game');keyboard(c,-.56,.62,.86,false);gamepad(c,...on(1.02,.5),1);
  local(c,1.56,tableTop,.1,()=>{glow(c,0,-.2,.5,.42,'#c792ff',.5);for(const j of [-1,1,0])shape(c,[[j*.1-.06,0],[j*.16-.07,-.3+.08*abs(j)],[j*.2,-.46+.13*abs(j)],[j*.16+.07,-.3+.08*abs(j)],[j*.1+.06,0]],j?'#a577dd':'#c9a2f5',{r:.01,w:.026})});
  pencils(c,-1.02,.05);
 }else if(role==='copy'){
  monitor(c,1.05,-.4,.76,1.28,'paper',{skew:-.05});
  local(c,-.36,tableTop,-.02,()=>{rect(c,-.66,-.62,1.32,.62,'#4b4353',{r:.06});screen(c,-.6,-.57,1.2,.5,'paper')});
  keyboard(c,-.36,.24,1.32,true);
  local(c,.98,tableTop,.58,()=>{rect(c,-.17,-.3,.34,.36,'#4b4353',{r:.05,w:.03});rect(c,-.13,-.27,.26,.08,'#b8dcc6',{r:.01,w:0});for(let i=0;i<9;i++){c.fillStyle=i%3===2?'#f0a65c':'#c9bfb6';c.fillRect(-.12+(i%3)*.09,-.16+floor(i/3)*.065,.062,.042)}});
  rect(c,-1.4,-.8,.4,.26,cream,{r:.02,w:.028});pencils(c,-1.12,-.4);
 }else{
  monitor(c,0,-.45,1.8,1.0,'other');keyboard(c,-.55,.62,.86,false);mug(c,...on(1.1,.55),1);pencils(c,1.45,-.2);
 }
 if(!['robot','code','design'].includes(role))plant(c,1.66,tableTop,-.52,.5);
}
// yaw 0 faces the viewer. The backrest passes in front of the sitter as it turns.
export function chairSeat(c,boss=false){
 fade(c,0,.03,.74,.32,.34);
 for(let i=0;i<5;i++){const a=PI*2*i/5+.3;line(c,[[0,-.14],[cos(a)*.46,sin(a)*.21-.03]],INK,.085);oval(c,cos(a)*.47,sin(a)*.21,.06,.05,'#5a4e5c',{w:.03})}
 line(c,[[0,-.12],[0,-.42]],INK,.13);line(c,[[0,-.14],[0,-.42]],'#a79ba5',.06);
 const s=boss?1.2:1;rect(c,-.5*s,-.66*s,s,.36*s,boss?'#5b3a45':'#75535a',{r:.16});
}
export function chairBack(c,yaw,boss=false){
 const s=boss?1.25:1,k=abs(cos(yaw)),w=(.36+.68*k)*s,x=-sin(yaw)*.4,y=-cos(yaw)*.4*KZ-.5;
 rect(c,x-w/2,y-.92*s,w,.98*s,boss?'#4b2f3c':'#d8ad80',{r:.19});
 if(k>.35)rect(c,x-w/2+.09,y-.83*s,w-.18,.79*s,boss?'#6b4450':'#7d5a60',{r:.15,w:.03});
 if(k>.5)line(c,[[x-w*.27,y-.7*s],[x-w*.3,y-.4*s],[x-w*.26,y-.2*s]],'#ffffff26',.05);
}
export function folder(c,i,n){
 const color=['#f0a64d','#8cc3cf','#86b277','#5f88bd','#e0854c','#d8869a','#8c9fd6'][i%7];
 rect(c,-.42,-.42,.84,.42,cream,{r:.03,w:.026});
 shape(c,[[-.46,0],[-.46,-.34],[-.46+(i%3)*.26,-.34],[-.42+(i%3)*.26,-.43],[-.16+(i%3)*.26,-.43],[-.12+(i%3)*.26,-.34],[.46,-.34],[.46,0]],color,{r:.035,w:.034});
 line(c,[[-.36,-.24],[-.02,-.24]],'#fff6df',.032);
}
