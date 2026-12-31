import {KZ,KY,INK,LINE,PI,sin,cos,abs,min,max,floor,round,flat,mix,smooth,path,finish,shape,rect,oval,line,limb,within,glow,fade} from './ink.js';
import {mug,gamepad,chairSeat,chairBack,cream,brass} from './props.js';
const wash={robot:['#86cfae','#4d9b84','#d3f3de'],code:['#b3a4f2','#7463c4','#e4deff'],chief:['#8767c0','#553f8d','#d6bdf0'],
 game:['#e394cc','#a4569f','#fbd9ef'],design:['#6f9fe6','#3f68b5','#c5def8'],copy:['#f5a24e','#c56a36','#ffe0a6'],other:['#74c7cb','#3e8f99','#c9f2ec'],host:['#4d4964','#363249','#f0b98d']};
// 组员戴素色头盔，颜色随部门，不沿用负责人的皇冠、贝雷帽等标志。
for(const k of Object.keys(wash))if(k!=='host')wash['crew-'+k]=wash[k];
export const tint=r=>(wash[r]||wash.other)[0];
function eyes(c,yaw,face,blink,big){
 for(const s of [-1,1]){
  const a=yaw+s*.34;if(cos(a)<.12)continue;
  const x=sin(a)*.5,k=max(.45,cos(a));
  if(face==='smile'||blink)line(c,[[x-.07*k,.075],[x,blink?.1:.02],[x+.07*k,.075]],big?INK:'#a9fff2',.042);
  else if(big)oval(c,x,.06,.047*k,.07,INK,{line:0});
  else{oval(c,x,.05,.058*k,.105,'#a9fff2',{line:0});oval(c,x-.014,.015,.022,.034,'#ffffff',{line:0})}
 }
}
function helmet(c,role,yaw,p){
 const [a,b,l]=wash[role]||wash.other,cy=cos(yaw),sy=sin(yaw),R=.545,pale=role==='copy'||role==='design';
 const ear=s=>{const t=yaw+s*PI/2;return {x:sin(t)*.535,front:cos(t)>=-.05,k:abs(cos(t))}};
 const pads=['code','game','robot','other'].includes(role)?[-1,1].map(ear):[];
 const pad=e=>{const w=role==='robot'||role==='other'?.1:.125;oval(c,e.x,.03,w+.09*e.k,role==='robot'||role==='other'?.15:.21,b);oval(c,e.x+.02*Math.sign(e.x),.03,(w+.09*e.k)*.55,.11,l,{w:.028})};
 for(const e of pads)if(!e.front)pad(e);
 if(role==='game')for(const s of [-1,1])shape(c,[[s*.46+sy*.05,-.2],[s*.46+sy*.05,-.72],[s*.12+sy*.05,-.46]],b,{r:.07});
 oval(c,0,0,R,R*.965,pale?'#fdf1da':a);
 within(c,()=>{oval(c,.2,.26,.62,.5,pale?'#e2bd9430':b+'38',{line:0});oval(c,-.2,-.3,.24,.13,'#ffffff3d',{line:0,turn:-.5})});
 // Visor slides around the helmet with the heading.
 if(cy>-.45){
  const k=smooth((cy+.45)/1.1),x=sy*.34,w=.44*mix(.35,1,k),h=.33;
  c.save();c.beginPath();c.ellipse(0,0,R-.015,R*.965-.015,0,0,2*PI);c.clip();
  rect(c,x-w-.065,.06-h-.05,2*w+.13,2*h+.1,role==='chief'?l:cream,{r:.27,w:.034});
  rect(c,x-w,.06-h,2*w,2*h,p.dim?'#6b6675':'#38314a',{r:.23,w:.03});
  if(!p.dim){
   line(c,[[x-w*.62,-.13],[x-w*.3,-.175],[x+w*.1,-.18]],'#ffffff3b',.045);
   eyes(c,yaw,p.face,p.blink);
   for(const s of [-1,1]){const t=yaw+s*.62;if(cos(t)>.25)oval(c,sin(t)*.5,.2,.055*cos(t),.032,'#f49b8d',{line:0})}
   if(cy>.2)line(c,[[sy*.5-.055,.215],[sy*.5,.245],[sy*.5+.055,.215]],'#a9fff2',.028);
  }else line(c,[[x-.12,.06],[x+.12,.06]],'#c9c2cc',.045);
  c.restore();
 }else if(role==='code'||role==='other')line(c,[[-.17,.16],[0,.21],[.17,.16]],b,.04);
 for(const e of pads)if(e.front)pad(e);
 if(role==='code'||role==='game'){
  c.beginPath();c.ellipse(0,.0,.55,.6,0,PI*1.07,PI*1.93);c.strokeStyle=INK;c.lineWidth=.155;c.lineCap='round';c.stroke();c.strokeStyle=l;c.lineWidth=.08;c.stroke();
 }else if(role==='design'){
  shape(c,[[-.62,-.17],[-.5,-.55],[0,-.68],[.52,-.5],[.6,-.2],[.2,-.29],[-.24,-.28]],a,{r:.17});within(c,()=>oval(c,.24,-.15,.5,.2,b+'66',{line:0}));
  line(c,[[-.02,-.66],[.03,-.77]],INK,.07);oval(c,.37-sy*.1,-.3,.05,.05,brass,{w:.026});
 }else if(role==='copy'){
  c.beginPath();c.ellipse(0,-.13,.575,.54,0,PI,2*PI);c.closePath();finish(c,a);
  within(c,()=>{for(let i=-3;i<=3;i++)line(c,[[i*.17,-.1],[i*.15,-.4],[i*.05,-.68]],b,.036)});
  rect(c,-.6,-.27,1.2,.2,l,{r:.09});for(let i=-4;i<=4;i++)line(c,[[i*.125,-.22],[i*.125,-.13]],'#d99a57',.026);
  oval(c,0,-.72,.14,.13,l);
 }else if(role==='chief'){
  shape(c,[[-.27,-.45],[-.33,-.79],[-.14,-.63],[0,-.86],[.14,-.63],[.33,-.79],[.27,-.45]],'#f6c25a',{r:.025});
  for(const [x,y]of [[-.33,-.8],[0,-.87],[.33,-.8]])oval(c,x,y,.043,.043,'#fff0b8',{w:.024});oval(c,0,-.55,.045,.05,'#e56a5a',{w:.024});
 }else if(role!=='game'){
  line(c,[[.0,-.5],[.06,-.7]],INK,.05);oval(c,.07,-.75,.085,.085,p.dim?'#b8b1b5':'#ffd678');
 }
}
function director(c,yaw,p){
 const cy=cos(yaw),sy=sin(yaw),skin='#f3c096',hair='#4a2b2b';
 for(const s of [-1,1]){const t=yaw+s*PI/2;oval(c,sin(t)*.545,.06,.09,.12,skin)}
 oval(c,0,-.02,.565,.565,cy>-.2?skin:hair);
 if(cy>-.35){
  c.save();c.beginPath();c.ellipse(0,-.02,.545,.545,0,0,2*PI);c.clip();
  if(abs(sy)>.35)oval(c,-sy*.5,-.02,.42*abs(sy)+.04,.62,hair,{line:0});
  for(const s of [-1,1]){
   const a=yaw+s*.38;if(cos(a)<.05)continue;const x=sin(a)*.54,k=max(.5,cos(a));
   oval(c,x,.075,.165*k,.15,'#ffffff55',{w:.042});line(c,[[x-.1*k,-.13],[x,-.16],[x+.1*k,-.13]],hair,.045);
  }
  const m=sin(yaw)*.54;if(cy>.1){line(c,[[m-.05,.05],[m+.05,.05]],INK,.034);line(c,[[m-.09,.29],[m,.33],[m+.09,.29]],'#a4513f',.034);oval(c,m,.17,.034,.025,'#e8a27e',{line:0})}
  eyes(c,yaw*1.05,p.face,p.blink,true);
  for(const s of [-1,1]){const t=yaw+s*.7;if(cos(t)>.2)oval(c,sin(t)*.5,.21,.065*cos(t),.036,'#ef9a82',{line:0})}
  c.restore();
 }
 if(cy>-.2){
  shape(c,[[-.59,.05],[-.62,-.3],[-.36,-.63],[.05,-.72],[.45,-.58],[.63,-.24],[.57,.04],[.47,-.2],[.24+sy*.2,-.32],[-.06+sy*.2,-.2],[-.34+sy*.15,-.31],[-.5,-.12]],hair,{r:.08});
  line(c,[[-.3,-.52],[0,-.6],[.24,-.5]],'#75483f',.04);
 }else{shape(c,[[-.59,.12],[-.6,-.3],[-.3,-.66],[.3,-.66],[.6,-.3],[.59,.12],[.3,.4],[0,.44],[-.3,.4]],hair,{r:.18});line(c,[[-.26,-.45],[-.3,-.15],[-.2,.12]],'#75483f',.045);line(c,[[.1,-.5],[.16,-.2],[.12,.1]],'#75483f',.045)}
}
function bubble(c,kind){
 c.save();c.translate(.62,-2.28);
 const urgent=kind==='!';
 shape(c,[[-.3,-.27],[.3,-.27],[.3,.2],[-.08,.2],[-.26,.36],[-.2,.2],[-.3,.2]],urgent?'#ffcf6b':'#fff8e6',{r:.12,w:.036});
 if(kind==='…')for(let i=-1;i<=1;i++)oval(c,i*.14,-.03,.042,.042,INK,{line:0});
 else if(kind==='♥')shape(c,[[0,.12],[-.17,-.06],[-.09,-.18],[0,-.09],[.09,-.18],[.17,-.06]],'#ea6d6a',{r:.05,w:.026});
 else if(kind==='♪'){oval(c,-.06,.06,.065,.05,INK,{line:0});line(c,[[-.005,.05],[0,-.17],[.11,-.12]],INK,.036)}
 else if(kind==='✓')line(c,[[-.14,-.03],[-.04,.08],[.15,-.14]],'#2f8a6b',.07);
 else if(kind==='×'){line(c,[[-.11,-.14],[.11,.08]],'#c9473d',.07);line(c,[[.11,-.14],[-.11,.08]],'#c9473d',.07)}
 else if(kind==='z'){line(c,[[-.17,-.15],[-.02,-.15],[-.17,.05],[-.02,.05]],INK,.036);line(c,[[.05,-.08],[.15,-.08],[.05,.05],[.15,.05]],INK,.03)}
 else if(urgent){rect(c,-.17,-.15,.34,.24,'#fffaf0',{r:.03,w:.03});line(c,[[-.16,-.14],[0,-.01],[.16,-.14]],INK,.028)}
 else{line(c,[[-.09,-.11],[0,-.19],[.1,-.1],[0,.0],[0,.03]],INK,.045);oval(c,0,.11,.028,.028,INK,{line:0})}
 c.restore();
}
// Origin is the floor under the figure. Hands arrive in the figure's own 3-D frame.
export function figure(c,p){
 const role=p.role,[a,b,l]=wash[role]||wash.other,host=role==='host',yaw=p.yaw,cy=cos(yaw),sy=sin(yaw),drop=p.drop||0;
 const q=(x,y,z)=>[x*cy+z*sy,(z*cy-x*sy)*KZ-(y+p.lift)*KY],depth=(x,z)=>z*cy-x*sy;
 if(p.shadow)oval(c,0,-p.lift*KY+.01,.5,.2,'#5a2a3445',{line:0});
 if(p.chair)chairSeat(c,host);
 const back=()=>p.chair&&chairBack(c,p.chairYaw,host);
 if(p.chair&&cos(p.chairYaw)>=0)back();
 const leg=s=>{
  const f=p.stride*sin(p.phase)*s,up=p.stride*max(0,cos(p.phase)*s)*.17,sit=p.sit;
  const hip=q(s*.17,.66-drop*.4,0),knee=q(s*(.2+drop*.13),.42+sit*.2+up*.6-drop*.05,.05+f*.14+sit*.34+drop*.3),foot=q(s*(.19+drop*.06),.07+up+sit*.2,.04+f*.3+sit*.34);
  limb(c,[hip,knee,foot],host?'#3e3a52':b,.15);oval(c,foot[0]+sy*.05,foot[1]-.02+max(0,cy)*.03,.15,.1,host?'#6b4433':'#51455c');
 };
 const legs=[-1,1].sort((m,n)=>depth(m*.17,0)-depth(n*.17,0));for(const s of legs)leg(s);
 const hands=p.hands.map((h,i)=>({h,s:i?1:-1,at:q(...h),front:h[3]??depth(h[0]*.6,h[2])>.02}));
 const arm=o=>{
  const {h,s}=o,sh=q(s*.33,1.22-drop*.42,.02),mid=q(s*(.47+.06*max(0,h[1]-1.3)),(1.2+h[1])/2-.17-drop*.12,h[2]*.4-.05);
  limb(c,[sh,mid,o.at],host?a:a,.15);oval(c,...o.at,.105,.1,host?l:cream,{w:.036});
 };
 const front=p.item&&(p.itemFront??cy>-.1);
 if(p.item&&!front)item(c,p,q,hands);
 for(const o of hands)if(!o.front)arm(o);
 // Bean body, belly patch, cape or jacket.
 const top=q(0,1.0-drop*.4,drop*.1),lean=p.tilt||0;
 c.save();c.translate(...top);c.rotate(lean);
 oval(c,0,.0,.385,.43,host?a:a);
 within(c,()=>{
  oval(c,.24,.3,.4,.4,b+'4d',{line:0});
  if(cy>-.15&&!host)oval(c,sy*.2,.04,.27*max(.4,cy),.32,role==='chief'?b:cream,{line:0});
  if(host&&cy>-.1){shape(c,[[sy*.18-.13,-.5],[sy*.18+.13,-.5],[sy*.18,.12]],cream,{r:.01,w:.026});line(c,[[sy*.18,-.34],[sy*.18+.01,.08]],'#c4564c',.07)}
 });
 if((role==='chief'||role==='design')&&cy<.35){
  const k=smooth((.35-cy)/.8);shape(c,[[-.32*k-sy*.18,-.36],[.32*k-sy*.18,-.36],[.39*k-sy*.3,.4],[-.39*k-sy*.3,.4]],role==='chief'?b:b,{r:.08});
  if(cy<-.2&&role==='chief')shape(c,[[0,-.13],[.1,0],[0,.13],[-.1,0]],brass,{r:.01,w:.026});
 }
 rect(c,-.25,-.48,.5,.14,host?b:l,{r:.06,w:.034});c.restore();
 // Head.
 const hy=(p.sit?1.87:1.8)-drop*.42+p.nod*.02;
 const head=q(0,hy,.03+drop*.18);c.save();c.translate(head[0],head[1]+p.nod*.03);c.rotate(p.roll||0);
 (host?director:helmet)(c,host?p.look:role,host?p:p.look,p);c.restore();
 if(p.chair&&cos(p.chairYaw)<0)back();
 if(front)item(c,p,q,hands);
 for(const o of hands)if(o.front)arm(o);
 if(p.over)item(c,{...p,item:p.over},q,hands);
 if(p.bubble)bubble(c,p.bubble);
}
function item(c,p,q,hands){
 const [r,l]=hands.map(h=>h.at),m=[(r[0]+l[0])/2,(r[1]+l[1])/2];
 if(p.item==='mug'){mug(c,m[0],m[1]+.1,1.15);return}
 if(p.item==='laptop'){shape(c,[[m[0]-.36,m[1]-.2],[m[0]+.36,m[1]-.2],[m[0]+.4,m[1]+.2],[m[0]-.4,m[1]+.2]],'#cfd6e6',{r:.05});oval(c,m[0],m[1],.055,.055,'#fff8e6',{w:.024});return}
 if(p.item==='pad')return gamepad(c,...m,.9);
 if(p.item==='folder'){c.save();c.translate(m[0],m[1]+.16);rect(c,-.36,-.46,.72,.5,'#5b78b4',{r:.04});rect(c,-.28,-.4,.56,.38,cream,{r:.02,w:.026});rect(c,-.2,-.32,.26,.07,'#f0a64d',{r:.01,line:0});for(let i=0;i<2;i++)line(c,[[-.2,-.18+i*.08],[.2,-.18+i*.08]],'#b99c7c',.022);c.restore();return}
 if(p.item==='book'){
  c.save();c.translate(...m);shape(c,[[0,-.12],[-.34,-.2],[-.36,.13],[0,.2],[.36,.13],[.34,-.2]],teal2,{r:.03});
  for(const s of [-1,1])shape(c,[[0,-.1],[s*.29,-.17],[s*.3,.1],[0,.15]],'#fff8e6',{r:.02,w:.024});for(const s of [-1,1])for(let i=0;i<3;i++)line(c,[[s*.06,-.05+i*.055],[s*.24,-.09+i*.055]],'#b99c7c',.018);
  if(p.flip>0&&p.flip<1){const x=cos(p.flip*PI)*.3;shape(c,[[0,-.1],[x,-.14-.2*sin(p.flip*PI)],[x,.12-.2*sin(p.flip*PI)],[0,.15]],'#fffdf4',{r:.02,w:.024})}
  c.restore();return;
 }
 if(p.item==='can'){
  const s=Math.sign(sin(p.yaw))||1;c.save();c.translate(m[0],m[1]+.05);c.rotate(s*p.pour*.55);
  oval(c,-s*.2,-.06,.13,.15,null,{w:.05});line(c,[[s*.12,.06],[s*.34,-.02],[s*.44,-.18]],INK,.13);line(c,[[s*.12,.06],[s*.34,-.02],[s*.44,-.18]],'#7fb59a',.07);
  shape(c,[[-.17,-.18],[.17,-.18],[.2,.18],[-.2,.18]],'#6aa58c',{r:.05});c.restore();
  if(p.pour>.5)for(let i=0;i<4;i++)oval(c,m[0]+s*(.5+.03*i),m[1]+.16+((i*.17+p.drip*.25)%.7),.022,.045,'#8fc9e0',{line:0});return;
 }
 if(p.item==='bar'){for(const h of [r,l]){line(c,[[h[0]-.16,h[1]],[h[0]+.16,h[1]]],INK,.09);for(const s of [-1,1])rect(c,h[0]+s*.17-.055,h[1]-.13,.11,.26,'#5f8f8b',{r:.04,w:.03})}return}
 if(p.item==='scoop'){c.save();c.translate(...r);c.rotate(p.pour*1.1);line(c,[[-.04,0],[.16,0]],INK,.08);shape(c,[[.12,-.1],[.38,-.1],[.34,.09],[.16,.09]],'#6aa58c',{r:.04,w:.03});oval(c,.25,-.09,.12,.035,'#c98042',{line:0});c.restore();return}
 if(p.item==='wand'){const [x,y]=p.tip;line(c,[r,[mix(r[0],x,.5),mix(r[1],y,.5)-.06],[x,y]],INK,.05);line(c,[[x,y],[mix(x,p.toy[0],.6)+.05,mix(y,p.toy[1],.55)],p.toy],'#8d6a55',.022)}
}
const teal2='#4f8f8b';
const step=(t,n)=>floor(t*n+1e-6)/n;
// 组员坐在负责人工位旁。姿态只反映派工状态，不推测内容。
export function crewPose(w,role,side,n,t,reduce){
 const k=n*1.9+side,slow=reduce?0:step(t+k,2.5),fast=reduce?0:step(t+k,6),o={role:'crew-'+role,yaw:-side*.55,look:-side*.45,lift:0,sit:0,drop:.34,stride:0,phase:0,nod:0,roll:0,shadow:true,face:'',blink:!reduce&&(t+k*2.3)%4.9<.16,chair:false,dim:w.state==='unknown',bubble:'',hands:[[-.3,.86,.42],[.3,.86,.42]]};
 if(w.state==='work'){o.item='laptop';o.itemFront=true;o.nod=.5*sin(fast*4);o.hands=[[-.27,.95+.05*max(0,sin(fast*11)),.44],[.27,.95+.05*max(0,-sin(fast*11)),.44]]}
 else if(w.state==='rest'){o.item='laptop';o.itemFront=true;o.blink=true;o.nod=1.4+.3*sin(slow);o.roll=.1;o.bubble='z'}
 else o.bubble=w.state==='done'?'✓':w.state==='failed'?'×':'?';
 if(w.state==='done')o.face='smile';
 return o;
}
// Pose vocabulary. It reads the frozen behaviour state and invents nothing.
export function pose(a,t,reduce,age,world){
 const p=a.p,host=p.role==='host',go=a.route.length>0,home=a.node===a.seat&&!go,kind=go?'':a.node,k=p.slot*1.37+(host?.6:0);
 const o={role:p.role,yaw:a.angle,look:a.angle,lift:0,sit:0,stride:0,phase:0,nod:0,roll:0,shadow:!home,face:'',blink:false,chair:false,hands:null,dim:p.paused||p.partial,bubble:''};
 const slow=reduce?0:step(t+k,2.5),mid=reduce?0:step(t+k,8),beat=(t+k*2.1)%5.3;
 o.blink=!reduce&&beat<.15;
 const rest=[[-.46,.72,.1],[.46,.72,.1]];o.hands=rest;
 if(go){
  o.stride=a.stride;o.phase=a.phase;const s=a.stride*sin(a.phase);
  o.hands=[[-.47,.76,.28*s],[.47,.76,-.28*s]];o.nod=abs(cos(a.phase))*a.stride*1.1;
  if(a.wave&&!reduce)o.hands[0]=[-.66+.1*sin(a.wave*14),1.72,.2];
  if(a.target==='visit'){o.item='folder';o.hands=[[-.3,1.04,.42],[.3,1.04,.42]]}
  else if(p.pending&&p.state==='wait')o.bubble='!';
  return o;
 }
 if(home){
  o.sit=1;o.chair=true;o.chairYaw=o.yaw;o.lift=.03;
  if(host){
   o.lift=.36;o.hands=[[-.34,1.18,.62],[.34,1.16,.62]];o.nod=sin(slow*1.4)*.5;o.look+=.2*sin(step(t,.7)*1.3);
   if(p.state==='idle')o.face='smile';return o;
  }
  if(p.state==='work'&&!p.own&&p.crew?.length){
   // 只有组员在做时，负责人转过来看着他们，不假装自己在敲键盘。
   const s=sin(a.angle)>=0?1:-1;o.yaw=o.chairYaw=s*.6;o.look=s*.5+.45*sin(step(t+k,.5)*1.1);o.nod=.4*sin(slow*1.3);
   o.hands=[[-.24,.95,.36],[.24,.95,.36]];o.hands[s>0?1:0]=[s*.55,1.2+.05*sin(slow*2),.4];return o;
  }
  if(p.state==='work'){
   const burst=sin((t+k)*.9)>-.55,u=burst?mid:0;
   if(p.role==='design')o.hands=[[-.3,1.36,.66],[.26+.16*sin(u*3.1),1.42+.05*sin(u*5),.7]];
   else if(p.role==='robot')o.hands=[[-.26,1.5+.05*sin(u*9),.66],[.24,1.46,.68]];
   else o.hands=[[-.25,1.4+.09*max(0,sin(u*12)),.62],[.25,1.4+.09*max(0,-sin(u*12)),.62]];
   o.nod=burst?.5*sin(mid*4):0;o.look+=.16*sin(step(t+k,1.1)*1.4);return o;
  }
  if(o.dim||p.state==='unknown'){o.bubble='?';o.nod=1.4;o.hands=[[-.3,.9,.34],[.3,.9,.34]];return o}
  // Anyone free turns the chair around, so an idle face is visible at a glance.
  const side=sin(a.angle)>=0?1:-1,wait=p.state==='wait';
  o.yaw=o.chairYaw=side*(wait?.95:.4);o.look=o.yaw*(wait?.7:.6)+.2*sin(step(t+k,.6)*1.7);
  o.hands=[[-.22,.92,.36],[.22,.92,.36]];o.nod=.45*sin(slow*1.7);
  if(wait){o.bubble=p.pending?'!':'…';o.hands[side>0?1:0]=[side*.32,1.32,.42]}
  else if((t+k*3)%21<8.5&&!reduce){o.item='mug';const sip=smooth(max(0,sin(step(t+k,6)*.9))*1.6-.6);o.hands=[[-.13,1.05+.38*sip,.42],[.13,1.05+.38*sip,.42]];o.nod-=sip}
  else o.face=(t+k)%11<4.2?'smile':'';
  return o;
 }
 const f=reduce?1:smooth((age-.09)/.5);
 if(kind==='visit'){
  o.item='folder';o.lift=.05;const h=reduce?1:smooth(age*.74);o.hands=[[-.3,1.04+.62*h,.42+.14*h],[.3,1.04+.62*h,.42+.14*h]];o.bubble='!';o.nod=sin(slow*2)*.5;o.itemFront=true;for(const v of o.hands)v[3]=true;return o;
 }
 if(kind.startsWith('peer:')){o.look+=.28*sin(slow*1.1);o.hands=sin(slow*.9)>.2?[[-.47,.8,.1],[.52,1.34+.08*sin(mid*4),.34]]:rest;o.nod=.5*sin(slow*2.4);if((age+k)%6<2.2)o.bubble='…';return o}
 if(kind==='stretch'){const u=reduce?.8:.5+.5*sin(mid*1.5);o.hands=[[-.5-.1*u,.9+1.3*u*f,.08],[.5+.1*u,.9+1.3*u*f,.08]];o.face='smile';o.yaw=o.look=a.angle*.5;o.tilt=.06*sin(mid*1.5);return o}
 if(kind==='water'){o.item='can';o.yaw=o.look=PI*.38;o.pour=reduce?.6:f*(.5+.5*sin(mid*1.7-1));o.drip=reduce?0:step(t,8)%4;o.hands=[[-.08,1.02+.16*o.pour,.42],[.12,1.02+.14*o.pour,.44]];o.nod=.8;return o}
 if(kind==='read'){o.item='book';o.look*=.7;o.nod=1.1+.2*sin(slow);o.hands=[[-.32,1.06,.46],[.32,1.06,.46]];o.flip=reduce?0:smooth(((step(age,10)+2.65)%4.4-3.4)/.9);return o}
 if(kind==='gym'){o.lift=.2;o.stride=reduce?0:min(1,age*2.5);o.phase=mid*8.6+(reduce?0:step(t,12)*2);const s=o.stride*sin(o.phase);o.hands=[[-.44,1.02,.32*s],[.44,1.02,-.32*s]];o.nod=abs(cos(o.phase))*o.stride*1.6;return o}
 if(kind==='yoga'){o.item='bar';const u=reduce?.4:.5+.5*sin(mid*1.9);o.hands=[[-.52,.98+.72*u,.2],[.52,.98+.72*u,.2]];o.face=u>.7?'smile':'';o.nod=-u*.6;o.lift=.02;return o}
 if(kind.startsWith('arcade')){const u=reduce?0:mid;o.hands=[[-.34+.05*sin(u*4),1.18,.5],[.2,1.18+.05*max(0,sin(u*9)),.52]];o.roll=.05*sin(u*2.2);o.nod=.7*abs(sin(u*3.4));o.look+=.24*(a.peer||0)*-1*(sin(slow*1.3)>.4?1:0);if(a.peer&&(t+k)%7<1.8)o.bubble='♪';return o}
 if(kind==='tea'||kind==='coffee'){
  const sip=reduce?0:smooth(max(0,sin(step(t+k,6)*1.17))*1.8-.8);
  if(kind==='tea'){o.sit=a.sit;o.lift=.12*a.sit;o.shadow=false;o.yaw=.2}
  else if(age>2.4||reduce)o.yaw=-.5*(reduce?1:smooth((age-2.4)/.8))+a.angle*(reduce?0:1-smooth((age-2.4)/.8));
  o.look=o.yaw+(a.peer?a.peer*.5:.15*sin(slow));
  if(kind==='coffee'&&age<2.4&&!reduce)o.hands=[[-.2,1.42,.5],[.4,.9,.2]];
  else{o.item='mug';o.hands=[[-.14,1.08+.36*sip,.44],[.14,1.08+.36*sip,.44]];o.nod=-sip}
  o.face=a.peer?'smile':'';if(a.peer&&(age+k)%8<2.6)o.bubble=kind==='tea'?'…':'♪';return o;
 }
 const care=world?.care;
 if(care&&care.actor===a){
  o.drop=care.bend;o.face='smile';o.nod=.7*care.bend;o.look=a.angle-.35;o.yaw=a.angle-.25;
  const reach=(x,z,y)=>{const dx=x-a.x,dz=z-a.z,s=sin(o.yaw),u=cos(o.yaw);return [dx*u-dz*s,y,dx*s+dz*u,true]};
  o.hands=[[-.4,.78,.3],[.42,.7,.24]];
  if(care.hand){const h=reach(...care.hand);o.hands[0]=o.hands[0].map((v,i)=>mix(v,h[i],care.contact));o.hands[0][3]=true}
  if(care.kind==='pet'&&age>3.2)o.bubble='♥';
  if(care.scoop){o.item='scoop';o.pour=care.pour;o.itemFront=true}
  if(care.wand){const [ox,oy]=flat(a.x,a.z);o.item='wand';o.itemFront=true;o.tip=[care.tip[0]-ox,care.tip[1]-oy];o.toy=[care.toy[0]-ox,care.toy[1]-oy]}
  return o;
 }
 o.nod=.4*sin(slow*2);return o;
}
export function signature(o){
 let s='';for(const k in o){const v=o[k];s+=typeof v==='number'?round(v*50)+',':Array.isArray(v)?v.flat().map(x=>typeof x==='number'?round(x*50):x)+';':v+'|'}return s;
}
