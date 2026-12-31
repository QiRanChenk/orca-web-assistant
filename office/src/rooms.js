import {KZ,KY,INK,LINE,PI,sin,cos,abs,min,max,floor,flat,jot,mix,path,finish,shape,rect,oval,line,limb,within,box,strokes,glow,fade,local} from './ink.js';
import {wood,cream,brass,teal,plant,books,whale,shelves,lamp,mug,screen,desk,gamepad} from './props.js';
import {width as W,wall as WX,pitch,deskAt} from './state.js';
const boardTones=['#dba06a','#d59862','#e0a873','#cf915c','#dda56d'];
const wallAt=(z,y)=>z*KZ-y*KY;
export const bowl={x:18.395,z:10.078},playSpot={x:18.533,z:11.882};
// Room plan constants. Interior partitions are cut low so aisles stay visible.
const LOW=.82,GLASS=8.17,PX=WX-.284;
function rug(c,x,z,w,d,color,edge){
 const [a,b]=flat(x-w/2,z-d/2);
 rect(c,a,b,w,d*KZ,color,{r:.12,w:.034});rect(c,a+.13,b+.09,w-.26,d*KZ-.18,null,{r:.08,line:edge,w:.045});
}
function boards(c,x,w,top,bottom,tone,step=.72){
 rect(c,x,top,w,bottom-top,tone,{r:.03});
 within(c,()=>{
  const n=Math.ceil(w/step);
  for(let i=0;i<n;i++){
   const a=x+w*i/n;
   if(i%2){c.fillStyle='#fff0cf14';c.fillRect(a,top,w/n,bottom-top)}
   line(c,[[a,top],[a+.01,(top+bottom)/2],[a,bottom]],'#5b2e2338',.03);
   if(jot(i,x)>0)line(c,[[a+w/n*.4,top+.2],[a+w/n*.45,mix(top,bottom,.5)]],'#5b2e231f',.024);
  }
  const g=c.createLinearGradient(0,top,0,bottom);g.addColorStop(0,'#ffdf9a40');g.addColorStop(.45,'#ffdf9a00');g.addColorStop(1,'#5a203430');
  c.fillStyle=g;c.fillRect(x,top,w,bottom-top);
 });
}
function windows(c){
 const top=wallAt(.1,4.62),sill=wallAt(.1,1.6),x=.1,w=WX-.24,h=sill-top;
 c.save();path(c,[[x,top],[x+w,top],[x+w,sill],[x,sill]],.05);
 const g=c.createLinearGradient(0,top,0,sill);
 g.addColorStop(0,'#35406f');g.addColorStop(.42,'#74679a');g.addColorStop(.7,'#d98b80');g.addColorStop(1,'#f8c07c');
 finish(c,g);c.clip();
 for(let i=0;i<26;i++)oval(c,x+w*(jot(i,1)+.5),top+h*.38*(jot(i,2)+.5),.017,.017,'#fff2ca',{line:0});
 oval(c,x+w*.79,top+.46,.27,.27,'#fff0c0',{line:0});oval(c,x+w*.79+.12,top+.4,.24,.24,'#4b4c7e',{line:0});
 for(const [a,b,s]of [[2.2,.62,1],[6.4,.42,1.25],[9.4,.86,.8]])for(let i=0;i<3;i++)oval(c,a+i*.42*s,top+b-(i===1)*.08,.46*s,.1,'#f3b8a43d',{line:0});
 for(const [layer,color,base]of [[0,'#8a6d92',.52],[1,'#594a78',.36]]){
  for(let i=0,a=x-.1;a<x+w;i++){
   const bw=.44+.5*(jot(i,layer,3)+.5),bh=h*(base*.55+.42*(jot(i,layer,4)+.5));
   c.fillStyle=color;c.fillRect(a,sill-bh,bw+.01,bh);
   if(jot(i,layer,7)>.25){c.fillRect(a+bw*.45,sill-bh-.22,.05,.25)}
   if(layer)for(let q=0;q<bh/.17-1;q++)for(let p=0;p<floor(bw/.15);p++)if(jot(p+i*3,q,8)>.08){c.fillStyle=jot(p,q+i,5)>.2?'#ffdf90':'#f7b26a';c.fillRect(a+.05+p*.15,sill-bh+.08+q*.17,.058,.075)}
   a+=bw+layer*.05;
  }
 }
 c.fillStyle='#ffffff12';for(const a of [1.3,5.4,10.6]){c.beginPath();c.moveTo(a,top);c.lineTo(a+.9,top);c.lineTo(a-.1,sill);c.lineTo(a-1,sill);c.fill()}
 c.restore();
 for(let i=0;i<6;i++){const a=x+w*i/5;rect(c,a-.075,top-.02,.15,h+.04,'#8b5540',{r:.02,w:.032})}
 rect(c,x-.1,top+h*.36,w+.2,.07,'#8b5540',{r:.02,w:.028});
 rect(c,x-.14,top-.16,w+.28,.2,'#9b6247',{r:.05});
 rect(c,x-.14,sill-.05,w+.28,.2,'#e2a56b',{r:.05});
 // Fairy lights sag from mullion to mullion.
 for(let i=0;i<5;i++){
  const a=x+w*i/5,b=x+w*(i+1)/5,y=top+.08;line(c,[[a,y],[(a+b)/2,y+.64],[b,y]],'#4c2f2b',.026);
  for(let j=1;j<8;j++){const u=j/8,px=mix(a,b,u),py=y+.64*2*u*(1-u);glow(c,px,py+.05,.2,.2,'#ffd98c',.55);oval(c,px,py+.05,.043,.055,'#ffe7a6',{w:.018})}
 }
}
function boardFloor(c,front){
 rect(c,-.12,-.02,W+.24,front*KZ+.26,'#8a5540',{r:.12,w:.06});
 rect(c,0,0,W,front*KZ,boardTones[0],{r:.04,w:.036});
 within(c,()=>{
  const n=Math.ceil(front/.62);
  for(let i=0;i<n;i++){
   const y=front*KZ*i/n,h=front*KZ/n;
   for(let x=-1.6*(i%3)/2,j=0;x<W;j++){
    const len=3.1+2.2*(jot(i,j,2)+.5);c.fillStyle=boardTones[floor((jot(i,j,5)+.5)*5)];c.fillRect(x,y,len,h);
    line(c,[[x,y],[x,y+h]],'#8f573a5c',.026);
    if(jot(i,j)>-.2)line(c,[[x+len*.2,y+h*.45],[x+len*.4,y+h*(.45+.1*jot(j,i))],[x+len*.62,y+h*.5]],'#a4643f33',.022);
    x+=len;
   }
   line(c,[[0,y],[W/2,y+.012*jot(i,3)],[W,y]],'#8f573a66',.026);
  }
  const g=c.createLinearGradient(0,0,0,1.3);g.addColorStop(0,'#5a243a55');g.addColorStop(1,'#5a243a00');c.fillStyle=g;c.fillRect(0,0,W,1.3);
 });
}
function painting(c){
 const x=16.76,y=wallAt(.15,2.65);
 rect(c,x-.8,y-.5,1.6,1.02,brass,{r:.03});screen(c,x-.7,y-.41,1.4,.84,'design');rect(c,x-.7,y-.41,1.4,.84,null,{r:.01,w:.026});
}
// The immutable ground sheet: floor, back walls, rugs and pools of light.
export function ground(c,dims){
 const {front,rooms:Z,rows}=dims;
 boardFloor(c,front);
 // Light never spills past the building outline.
 c.save();c.beginPath();c.rect(-.16,-3.78,W+.32,front*KZ+4);c.clip();
 boards(c,0,WX,wallAt(.1,1.58),wallAt(.1,0),'#c5825a');rect(c,0,wallAt(.12,.26),WX,.21,'#8a5240',{r:.02,w:.03});
 windows(c);
 boards(c,WX,W-WX,wallAt(.1,4.72),wallAt(.1,0),'#b9674c',.9);
 rect(c,WX,wallAt(.12,.28),W-WX,.22,'#7b4336',{r:.02,w:.03});rect(c,WX-.06,wallAt(.1,4.84),W-WX+.14,.2,'#8f5641',{r:.05});
 glow(c,17,wallAt(.1,4.4),3.3,.85,'#ffd98a',.62);rect(c,14.5,wallAt(.1,4.5),5.1,.075,'#fff0b8',{r:.03,w:.026});
 painting(c);
 rug(c,17.093,4.46,5.62,6.4,'#cf9c80','#f3d3ac');
 rug(c,18.885,8.35,1.8,1.25,'#8fa79c','#e9dcb5');
 for(let j=0;j<9;j++)for(const s of [-1,1])line(c,[flat(18.885+s*.9,7.8+j*.137),flat(18.885+s*1.0,7.8+j*.137)],'#d9c79c',.03);
 // Rest rooms use their own wall washes and floor rugs.
 rug(c,3.999,Z+3.159,1.5,2.7,'#8d7fb0','#c9bfe0');
 const [gx,gy]=flat(10.3,Z+2.75);oval(c,gx,gy,2.5,.95,'#7a5a92',{w:.034});oval(c,gx,gy,2.24,.82,null,{line:'#e7a6c9',w:.045});oval(c,gx,gy,1.5,.52,'#8d6aa6',{line:0});
 rug(c,17.195,Z+2.476,4.3,3.9,'#d9bd8d','#a9744c');
 for(let i=2;i<rows;i++)rug(c,17.135,2.04+i*pitch,5.1,3.5,'#a98a7c','#ecd0a4');
 // Lamplight, twilight from the glass and a soft vignette on the boards.
 for(let r=0;r<rows;r++)for(let i=0;i<3;i++){const [x,z]=deskAt(r*3+i);glow(c,...flat(x-.7,z+1.3),2.1,1.0,'#ffe2a0',.36)}
 glow(c,...flat(19.1,3.2),2.4,1.7,'#ffe6a6',.5);glow(c,...flat(18.4,6.9),2.1,1.2,'#ffe2a0',.3);
 for(const [x,w]of [[2.6,3],[10,3.3],[17,3.2]])glow(c,...flat(x,Z+1.9),w,1.4,'#ffe0a0',.38);
 for(let i=0;i<5;i++){c.fillStyle='#ffd1a01c';const a=.5+i*2.7;c.beginPath();c.moveTo(a,.05);c.lineTo(a+2.1,.05);c.lineTo(a+2.7,1.7);c.lineTo(a+.6,1.7);c.fill()}
 c.save();c.beginPath();c.rect(0,0,W,front*KZ);c.clip();
 for(const [x,y,rx,ry]of [[0,front*KZ/2,1.5,front*.42],[W,front*KZ/2,1.2,front*.42],[W/2,front*KZ,W*.62,1.0]])glow(c,x,y,rx,ry,'#6a2b3c',.3);
 c.restore();c.restore();
}
function sideWall(c,x,z0,z1,h,glass){
 // A thin wall running into depth: its cap plus the near end.
 const a=wallAt(z0,h),b=wallAt(z1,h),e=wallAt(z1,0);
 if(glass){
  rect(c,x-.05,a,.12,e-a,'#c3e3dc59',{r:.02,w:.026,line:'#7e5a4c'});
  for(const z of [z0+.05,2.7,5.4,z1]){rect(c,x-.075,wallAt(z,h)-.03,.17,h*KY+.03,'#96604a',{r:.03,w:.03})}
  rect(c,x-.085,a-.06,.19,b-a+.1,'#a96d50',{r:.04,w:.034});
 }else{
  rect(c,x-.1,a,.2,b-a,'#e0a56e',{r:.04});rect(c,x-.1,b,.2,e-b,'#a5674a',{r:.03});
 }
}
function facadeWall(c,x0,x1,Z,tone,trim){
 const top=wallAt(Z,LOW),bottom=wallAt(Z,0);
 rect(c,x0,top-.11,x1-x0,.15,'#e6ad76',{r:.04});
 boards(c,x0,x1-x0,top+.03,bottom,tone,.62);rect(c,x0,bottom-.15,x1-x0,.15,trim,{r:.02,w:.03});
 glow(c,(x0+x1)/2,top+.22,(x1-x0)*.48,.5,'#ffe09a',.42);
}
// name, sort depth, paper bounds, artwork. Bounds include every inked edge.
export function furnish(dims,people){
 const {front,rooms:Z,rows}=dims,list=[];
 const put=(name,z,x0,y0,x1,y1,draw,extra)=>list.push({name,z,box:[x0,y0,x1,y1],draw,...extra});
 const thing=(name,x,z,l,t,r,b,draw,depth=z,extra)=>{const [px,py]=flat(x,z);put(name,depth,px-l,py-t,px+r,py+b,c=>{c.save();c.translate(px,py);draw(c);c.restore()},extra)};
 const pot=(x,z,s,k,y=0)=>{const [px,py]=flat(x,z,y);put('绿植',z,px-1.25*s,py-1.75*s,px+1.25*s,py+.32*s,c=>plant(c,x,y,z,s,k))};
 pot(5.06,.3,.78,0,1.72);pot(9.16,.3,.6,0,1.72);pot(12.95,.3,.84,0,1.72);
 thing('书架',1.102,.5,1.6,3.5,1.6,.6,c=>{shelves(c,0,0,2.02,2.6);whale(c,-.1,2.66,.05,1.02)},.7);
 pot(.4,.5,.82,1,2.66);pot(.42,3.95,.9,0);pot(4.286,7.326,1.0,1);pot(8.528,7.289,1.04,0);
 for(const p of people){const [x,z]=deskAt(p.slot);thing('办公桌',x,z,2.5,2.9,2.5,1.25,c=>desk(c,p.role),z+.88,{desk:p.id})}
 // Director's room.
 put('玻璃隔断',.12,PX-.2,wallAt(.05,2.35)-.2,PX+.2,wallAt(GLASS,0)+.1,c=>sideWall(c,PX,.08,GLASS,2.2,true));
 thing('书架',14.98,.56,1.4,3.5,1.4,.6,c=>{shelves(c,0,0,1.7,2.6);whale(c,0,2.66,.05,.9)},.75);
 pot(16.55,1.0,.8,0);pot(19.5,1.35,1.22,1);
 thing('落地灯',18.72,1.75,1.5,3.6,1.5,.3,c=>{
  glow(c,0,-2.72,1.45,1.25,'#ffe19a',.5);oval(c,0,0,.3,.13,brass);line(c,[[0,-.03],[0,-2.5]],INK,.105);line(c,[[0,-.03],[0,-2.5]],brass,.055);
  oval(c,0,-2.72,.37,.38,'#fff0bb');line(c,[[-.2,-2.55],[0,-2.45],[.2,-2.55]],'#f0b95e',.04);
 });
 thing('老板桌',17.541,4.193,2.9,2.5,2.9,1.1,c=>{
  fade(c,.05,.52,2.9,.7,.45);
  box(c,0,.05,0,4.5,1.34,1.6,'#9c573c',null,{grain:8});
  for(let i=0;i<13;i++){const x=-2.05+i*.342;line(c,[[x,-.46],[x,.36]],'#5b2e2366',.034)}
  box(c,0,1.4,0,4.86,.15,1.98,'#c27a49','#e2a466',{grain:10,r:.09});
  const on=(x,z)=>flat(x,z,1.55);
  shape(c,[on(-.95,-.66),on(1.0,-.66),on(1.08,.56),on(-1.02,.56)],'#6b4450',{r:.05,w:.03});
  shape(c,[on(-.4,-.3),on(.36,-.34),on(.42,.26),on(-.42,.3)],cream,{r:.02,w:.026});
  for(let i=0;i<3;i++)line(c,[on(-.28,-.14+i*.13),on(.24,-.16+i*.13)],'#b99c7c',.02);
  lamp(c,-2.05,1.55,-.2,1.08);mug(c,...on(-1.36,.42),1.05,'#e2b482');
 },4.193+.95);
 // Cat corner.
 thing('猫垫',18.612,6.455,1.4,1.0,1.4,.75,c=>{
  fade(c,0,.16,1.35,.56,.34);
  shape(c,[[-.95,-.62],[.95,-.62],[1.0,.36],[-1.0,.36]],'#b96a55',{r:.34});
  shape(c,[[-.74,-.4],[.74,-.4],[.78,.16],[-.78,.16]],'#f0c28d',{r:.26,w:.03});
  for(let i=0;i<13;i++)line(c,[[-.72+i*.12,.25],[-.68+i*.12,.25]],cream,.028);
 },5.6);
 thing('小夜灯',19.72,6.1,1.1,1.75,.6,.2,c=>{
  glow(c,0,-1.15,.5,.7,'#ffe09a',.5);oval(c,0,0,.17,.075,brass);line(c,[[0,-.02],[0,-1.05]],INK,.085);line(c,[[0,-.02],[0,-1.05]],brass,.04);
  shape(c,[[-.17,-1.36],[.17,-1.36],[.29,-.98],[-.29,-.98]],'#ffe3a3',{r:.05});
 });
 thing('猫碗',bowl.x,bowl.z,.5,.4,.5,.3,c=>{
  fade(c,0,.03,.42,.17,.3);oval(c,0,-.05,.245,.125,'#5e9a90');oval(c,0,-.09,.2,.085,'#6e4636',{w:.028});line(c,[[-.09,.03],[-.03,.05],[.05,.05]],cream,.03);
 },bowl.z-.2);
 // Partitions of the three rest rooms.
 for(const [a,b,tone,trim]of [[0,4.79,'#8fa584','#5f7a62'],[6.73,8.4,'#8b6a97','#5d4470'],[8.4,13.3,'#8b6a97','#5d4470'],[15.4,W,'#d99e63','#99603f']]){
  if(a===6.73)continue;
  put('隔墙',Z+.03,a-.1,wallAt(Z,LOW)-.3,b+.1,wallAt(Z,0)+.4,c=>facadeWall(c,a,b,Z,tone,trim));
 }
 for(const x of [.02,6.688,13.347,W-.02])put('矮墙',Z+.04,x-.2,wallAt(Z,LOW)-.2,x+.2,wallAt(Z+4.97,0)+.12,c=>sideWall(c,x,Z,Z+4.97,.92));
 // Gym.
 thing('跑步机',2.004,Z+2.207,1.2,2.5,1.2,1.25,c=>{
  fade(c,.04,.1,1.25,1.05,.4);
  shape(c,[[-.72,-1.0],[.72,-1.0],[.76,.82],[-.76,.82]],'#d3c3b4',{r:.12});shape(c,[[-.72,.7],[.76,.7],[.76,.86],[-.72,.86]],'#8f7c78',{r:.05,w:.03});
  shape(c,[[-.54,-.92],[.54,-.92],[.57,.7],[-.57,.7]],'#4f4657',{r:.05,w:.03});
  for(let i=0;i<4;i++)line(c,[[-.5,-.6+i*.36],[.5,-.6+i*.36]],'#75697c',.026);
  for(const s of [-1,1]){limb(c,[[s*.7,-.6],[s*.72,-1.7]],'#e6d9ca',.09);limb(c,[[s*.72,-1.66],[s*.7,-1.12]],'#4f4657',.09)}
  rect(c,-.6,-2.04,1.2,.44,'#4f4657',{r:.1});screen(c,-.46,-1.97,.92,.29,'wave');
 },Z+.9);
 thing('哑铃架',3.984,Z+1.058,1.2,1.4,1.2,.5,c=>{
  fade(c,0,.2,1.1,.32,.34);
  for(const s of [-1,1])rect(c,s*.78-.045,-.95,.09,1.15,'#5a4e5c',{r:.02,w:.03});
  for(let i=0;i<2;i++){rect(c,-.84,-.1-.44*i,1.68,.1,wood.front,{r:.02,w:.03});for(let j=-1;j<=1;j++){const x=j*.5,y=-.24-.44*i;line(c,[[x-.1,y],[x+.1,y]],'#d3c3b4',.07);for(const s of [-1,1])rect(c,x+s*.13-.055,y-.13,.11,.26,['#5f8f8b','#e08a50','#7f6fae'][j+1],{r:.04,w:.028})}}
 },Z+1.4);
 pot(.56,Z+.95,1.06,1);pot(5.95,Z+1.0,.8,0);
 thing('毛巾与壶铃',4.86,Z+2.05,.75,.7,.75,.35,c=>{
  for(let i=0;i<3;i++)rect(c,-.3,-.12-i*.13,.6,.18,i===1?'#a9bfca':cream,{r:.07,w:.03});
  oval(c,-.52,-.02,.17,.16,'#5a4e5c');oval(c,-.52,-.2,.09,.09,null,{w:.055});
 });
 // Arcade.
 for(let i=0;i<2;i++)thing('街机',9.32+1.98*i,Z+1.144,1.25,2.5,1.25,.95,c=>{
  const a=i?['#4f82c4','#3a609a','#9fd4f0']:['#b36bb5','#854b93','#f5b2d6'];
  fade(c,.02,.42,1.2,.42,.45);glow(c,0,.55,1.2,.4,a[2],.28);
  shape(c,[[-.76,-1.72],[.76,-1.72],[.8,.42],[-.8,.42]],a[0],{r:.07});within(c,()=>{c.fillStyle='#4a1f4426';c.fillRect(-.9,-.15,1.8,.8)});
  rect(c,-.8,-1.95,1.6,.36,a[1],{r:.07});rect(c,-.6,-1.87,1.2,.19,a[2],{r:.05,w:.028});
  for(let j=-1;j<=1;j++)shape(c,[[j*.3-.05,-1.7],[j*.3+.01,-1.85],[j*.3+.09,-1.85],[j*.3+.03,-1.7]],'#fff2c8',{r:.01,line:0});
  rect(c,-.64,-1.48,1.28,.78,'#37303f',{r:.05});screen(c,-.57,-1.42,1.14,.66,i?'space':'arc',i);
  shape(c,[[-.7,-.62],[.7,-.62],[.8,-.3],[-.8,-.3]],a[2],{r:.05});rect(c,-.8,-.3,1.6,.12,a[1],{r:.03,w:.03});
  line(c,[[-.38,-.46],[-.38,-.64]],INK,.05);oval(c,-.38,-.68,.07,.07,'#ef6f5e',{w:.028});
  for(let j=0;j<3;j++)oval(c,.06+j*.2,-.46,.06,.036,['#ffd86f','#8fe0c5','#f28d6b'][j],{w:.026});
  rect(c,-.2,.0,.4,.26,'#3f3548',{r:.03,w:.028});line(c,[[-.06,.08],[-.06,.16]],'#ffd86f',.03);line(c,[[.07,.08],[.07,.16]],'#ffd86f',.03);
 },Z+1.7);
 for(const [x,k]of [[8.3,'#c78bc4'],[12.42,'#74a3d6']])thing('凳子',x,Z+3.1,.5,.7,.5,.25,c=>{fade(c,0,.03,.46,.19,.34);oval(c,0,0,.25,.1,brass);line(c,[[0,-.03],[0,-.4]],INK,.11);line(c,[[0,-.03],[0,-.4]],'#d3c3b4',.055);oval(c,0,-.39,.31,.14,k);oval(c,0,-.46,.31,.14,k);oval(c,-.05,-.48,.17,.06,'#ffffff40',{line:0})});
 thing('游戏柜',12.76,Z+.85,.9,2.1,.9,.55,c=>{shelves(c,0,0,1.02,1.16);gamepad(c,-.12,-1.22,1.05);plant(c,.3,1.24,-.1,.52)},Z+1.0);
 // Tea corner.
 thing('沙发',16.644,Z+1.37,1.9,1.75,1.9,1.35,c=>{
  fade(c,0,.36,2.05,.62,.42);
  shape(c,[[-1.44,-1.42],[1.44,-1.42],[1.46,-.36],[-1.46,-.36]],'#e8a27e',{r:.24});line(c,[[0,-1.36],[.02,-.9],[0,-.6]],'#b9694f',.034);
  shape(c,[[-1.3,-.74],[1.3,-.74],[1.34,.16],[-1.34,.16]],'#f3bd96',{r:.14});rect(c,-1.34,-.12,2.68,.48,'#d98c68',{r:.1});line(c,[[0,-.7],[.01,-.3],[0,.32]],'#b9694f',.034);
  for(const s of [-1,1])shape(c,[[s*1.6,-.92],[s*1.2,-.92],[s*1.2,.4],[s*1.6,.4]],'#e8a27e',{r:.17});
  shape(c,[[.52,-1.08],[1.06,-.98],[.98,-.46],[.44,-.56]],'#6f8fa8',{r:.12});line(c,[[.62,-.92],[.9,-.86]],'#e9f0dc',.036);
 },Z+1.1);
 thing('咖啡柜',19.144,Z+1.201,1.25,2.35,1.15,.65,c=>{
  fade(c,0,.3,1.25,.4,.38);
  // Low enough that the cat corner behind it stays in view.
  box(c,0,.04,0,1.84,.8,1.1,'#b97650',null);for(let i=-1;i<=1;i++){rect(c,i*.58-.255,-.24,.51,.5,'#d9985f',{r:.03,w:.03});line(c,[[i*.58-.08,-.13],[i*.58+.08,-.13]],INK,.04)}
  box(c,0,.84,0,1.94,.12,1.2,'#d99a5c',wood.top);
  c.save();c.translate(.5,-.72);c.scale(.78,.72);rect(c,-.38,-.86,.76,.86,'#d8d3cc',{r:.09});rect(c,-.28,-.58,.56,.44,'#453c4d',{r:.05,w:.03});rect(c,-.28,-.79,.56,.13,'#5b8f8a',{r:.04,w:.028});oval(c,.2,-.73,.022,.022,'#ffdf7c',{line:0});rect(c,-.05,-.58,.1,.12,brass,{r:.02,w:.026});mug(c,0,-.16,.86);rect(c,-.34,-.13,.68,.1,'#b8b0aa',{r:.03,w:.028});c.restore();
  for(const [x,y,k]of [[-.66,-.74,cream],[-.3,-.74,'#f0b48a'],[-.5,-.52,'#a9bfca']])mug(c,x,y,.9,k);
 },Z+1.75);
 thing('茶几',17.777,Z+2.763,1.1,1.6,1.1,.45,c=>{
  fade(c,0,.06,1.05,.4,.36);for(const s of [-1,0,1])line(c,[[s*.42,-.5],[s*.52,s?.1:.24]],INK,.11),line(c,[[s*.42,-.5],[s*.52,s?.1:.24]],wood.dark,.055);
  oval(c,0,-.56,.82,.48,'#c98850');oval(c,0,-.65,.82,.48,wood.top);oval(c,0,-.65,.64,.36,null,{line:'#c98c5688',w:.026});
  plant(c,.24,.84,-.12,.52,1);mug(c,-.34,-.6,1);
 },Z+3.0);
 pot(19.75,Z+3.5,.8,1);
 for(let i=2;i<rows;i++){
  const z=2.04+i*pitch;pot(4.337,z-.7,.95,i%2);pot(8.507,z-.7,.95,(i+1)%2);
  // The first lounge sits right under the cat corner, so it has no tall shelf.
  if(i>2)thing('书架',17.5,z-1.19,1.8,2.6,1.8,.6,c=>shelves(c,0,0,2.9,1.76),z-1);pot(15.4,z-.7,1.1,1);
  thing('沙发',17.135,z+.38,2.1,1.5,2.1,.8,c=>{fade(c,0,.36,2.2,.5,.4);shape(c,[[-1.6,-1.05],[1.6,-1.05],[1.6,-.2],[-1.6,-.2]],'#a9707a',{r:.22});rect(c,-1.7,-.5,3.4,.86,'#c08a8c',{r:.2});line(c,[[0,-.45],[0,.3]],'#7d4a56',.034)});
  pot(19.3,z+.46,1,0);
 }
 return list;
}
