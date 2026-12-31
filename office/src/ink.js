// Storybook ink and flat wash on a plain 2D canvas. Everything is drawn in
// "paper units": one unit is one office unit, seen from a fixed gentle angle.
export const KZ=.62,KY=.785;
export const INK='#4c2f2b';
export const LINE=.042;
export const {PI,sin,cos,abs,min,max,hypot,floor,round}=Math;
export const flat=(x,z,y=0)=>[x,z*KZ-y*KY];
export const clamp=(v,a,b)=>max(a,min(b,v));
export const mix=(a,b,u)=>a+(b-a)*u;
export const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
// Stable per-position wobble, so a cached stamp and a direct redraw agree.
export const jot=(x,y,n=0)=>{const s=sin(x*127.1+y*311.7+n*74.7)*43758.5453;return s-floor(s)-.5};
export function path(c,pts,r=.04,wob=.016){
 const n=pts.length,cut=(a,b)=>{
  const d=hypot(b[0]-a[0],b[1]-a[1])||1,u=min(r,d/2)/d;return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];
 };
 c.beginPath();
 let last=cut(pts[0],pts[1%n]);c.moveTo(...last);
 for(let i=1;i<=n;i++){
  const p=pts[i-1],q=pts[i%n],s=pts[(i+1)%n],to=cut(q,p),d=hypot(to[0]-last[0],to[1]-last[1])||1;
  const k=jot(p[0]+q[0],p[1]+q[1],i)*wob*min(2.4,d);
  c.quadraticCurveTo((last[0]+to[0])/2-(to[1]-last[1])/d*k,(last[1]+to[1])/2+(to[0]-last[0])/d*k,...to);
  last=cut(q,s);c.quadraticCurveTo(...q,...last);
 }
 c.closePath();
}
export function finish(c,fill,line=INK,w=LINE){
 if(fill){c.fillStyle=fill;c.fill()}
 if(line&&w){c.strokeStyle=line;c.lineWidth=w;c.lineJoin='round';c.stroke()}
}
export function shape(c,pts,fill,{r=.04,line=INK,w=LINE,wob}={}){path(c,pts,r,wob);finish(c,fill,line,w)}
export function rect(c,x,y,w,h,fill,opt){shape(c,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],fill,opt)}
export function oval(c,x,y,rx,ry,fill,{line=INK,w=LINE,turn=0,from=0,to=2*PI}={}){
 c.beginPath();c.ellipse(x,y,max(.001,rx),max(.001,ry),turn,from,to);finish(c,fill,line,w);
}
export function line(c,pts,color=INK,w=LINE){
 c.beginPath();c.moveTo(...pts[0]);
 for(let i=1;i<pts.length-1;i++){
  const p=pts[i],q=pts[i+1];
  if(i===pts.length-2)c.quadraticCurveTo(...p,...q);
  else c.quadraticCurveTo(...p,(p[0]+q[0])/2,(p[1]+q[1])/2);
 }
 if(pts.length===2)c.lineTo(...pts[1]);
 c.strokeStyle=color;c.lineWidth=w;c.lineCap='round';c.lineJoin='round';c.stroke();
}
// An inked tube: outline first, then the wash on top.
export function limb(c,pts,color,w){line(c,pts,INK,w+LINE*1.9);line(c,pts,color,w)}
export function within(c,fn){c.save();c.clip();fn();c.restore()}
// Box centred on (x,z); y is its underside. Front face plus visible top.
export function box(c,x,y,z,w,h,d,front,top,{r=.045,shade=.16,w:lw=LINE,grain=0}={}){
 const a=z*KZ+d*KZ/2-y*KY,b=a-h*KY,e=b-d*KZ;
 if(top){
  rect(c,x-w/2,e,w,b-e+.01,top,{r,w:lw});
  if(grain)within(c,()=>strokes(c,x-w/2,e,w,b-e,grain,'#7a40221f'));
 }
 if(h>0){
  rect(c,x-w/2,b,w,a-b,front,{r:min(r,h*.3),w:lw});
  if(shade)within(c,()=>{c.fillStyle='rgba(82,32,44,'+shade+')';c.fillRect(x-w/2,mix(b,a,.62),w,a-b);
   if(grain)strokes(c,x-w/2,b,w,a-b,grain*.7,'#5e2c201c')});
 }
}
export function strokes(c,x,y,w,h,n,color,lw=.026){
 for(let i=0;i<n;i++){
  const u=jot(x+i,y,3)+.5,v=(i+.5+jot(x,y+i,5)*.7)/n,l=w*(.12+.27*(jot(i,x,8)+.5));
  const a=x+u*(w-l),b=y+v*h;
  line(c,[[a,b],[a+l*.5,b+jot(i,y)*.05],[a+l,b]],color,lw);
 }
}
export function glow(c,x,y,rx,ry,color,alpha=.5){
 c.save();c.translate(x,y);c.scale(rx,ry);
 const g=c.createRadialGradient(0,0,0,0,0,1);
 g.addColorStop(0,color+hex(alpha));g.addColorStop(.42,color+hex(alpha*.46));g.addColorStop(1,color+'00');
 c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
const hex=a=>round(clamp(a,0,1)*255).toString(16).padStart(2,'0');
export function fade(c,x,y,rx,ry,alpha=.3){glow(c,x,y,rx,ry,'#3b1722',alpha)}
export function local(c,x,y,z,fn,turn=0,scale=1){
 c.save();c.translate(...flat(x,z,y));if(turn)c.rotate(turn);if(scale!==1)c.scale(scale,scale);fn();c.restore();
}
