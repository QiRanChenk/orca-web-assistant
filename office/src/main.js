import {World,paper} from './stage.js';
import {project,labels,colors} from './state.js';
import css from './office.css';
import {workstation} from './work-ui.js';
const paths={
 back:'m14 5-7 7 7 7',close:'m6 6 12 12M18 6 6 18',next:'m9 5 7 7-7 7',
 file:'M5 3h9l5 5v13H5z M14 3v6h5M9 13h6M9 17h6',
 folder:'M2.5 18V6a2 2 0 0 1 2-2H9l2.5 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z',
 pause:'M8 5v14M16 5v14',play:'M6 4v16l14-8z',check:'m4 12 5 5 11-11'
};
const svg=(n,cl='')=>'<svg class="'+cl+'" aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[n]+'"/></svg>';
const roomNames={chiefRoom:'我的办公室',gym:'健身房',game:'游戏机房',tea:'休息茶水室',cats:'猫咪角'};
const button=(act,name,icon,body='',cls='')=>'<button type="button" data-act="'+act+'" title="'+name+'" aria-label="'+name+'" class="'+cls+'">'+(icon?svg(icon):'')+body+'</button>';
const node=(tag,cls='',str='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=str;return e};
const qLabel=f=>f.limited?'查看原因':f.count===null?'题数未知':f.count?f.count+' 题':'查看事项';
const liveCrew=p=>p.crew.filter(w=>['work','rest','unknown'].includes(w.state)).length;
const known=p=>Number.isSafeInteger(p.active)&&p.active>0;
const stateLabel=p=>p.paused?'已暂停'+(known(p)?' · 进行中 ×'+p.active:' · 状态未知'):known(p)?'进行中 ×'+p.active:p.state==='work'?'对话中':labels[p.state];
export function mount(host,{snapshot,onClose,readWork,onSelect,isHandling,onItem,preferences={}}){
 const root=host.attachShadow({mode:'open'}),media=matchMedia('(prefers-reduced-motion: reduce)');
 root.innerHTML='<style>'+css+'</style><div class="shell"><header>'+
 button('back','返回聊天','back')+'<h1>办公室</h1>'+
 '<span class="spacer"></span>'+button('motion','减少动态效果','pause')+button('tray','收件盘','folder','<span>收件盘</span><b class="count"></b>','inbox')+
 '</header><div class="viewport"><canvas tabindex="0" aria-label="平面办公室，点人或点桌打开，拖动或方向键查看其余区域"></canvas><div class="labels"></div><div class="notice" hidden role="status"></div><div class="message"><strong>办公室</strong><span>正在点亮台灯…</span></div></div>'+
 '<section class="roster" aria-label="全部助手" hidden></section>'+
 '<button class="veil" tabindex="-1" aria-label="收起" data-act="dismiss" hidden></button><aside class="panel" role="dialog" aria-modal="true" aria-labelledby="office-panel" hidden><header><h2 id="office-panel"></h2><span class="spacer"></span>'+button('dismiss','关闭面板','close')+'</header><section></section></aside></div>';
 const $=s=>root.querySelector(s),act=s=>$('[data-act="'+s+'"]'),events=new AbortController(),on=(el,event,fn,opts={})=>el.addEventListener(event,fn,{...opts,signal:events.signal});
 const viewport=$('.viewport'),canvas=$('canvas'),panel=$('.panel'),section=$('.panel section'),signs=$('.labels'),message=$('.message');
 const roster=$('.roster');
 const memory=preferences.seats??=new Map();
 let world=null,data,stopped=false,reduce=preferences.reduce??media.matches,frame=0,timer=0,last=0,points=null,pane='',filter='',ticket=0,signature='',prevFocus,failed=false;
 const badges=new Map(),areas=new Map();
 function action(name,fn){const b=node('button','row');b.type='button';b.setAttribute('aria-label',name);b.onclick=fn;return b}
 function present(kind,title,refresh=false){
  if(!pane){prevFocus=root.activeElement;clearSelection()}
  pane=kind;section.replaceChildren();$('#office-panel').textContent=title;
  panel.hidden=$('.veil').hidden=false;
  for(const el of [$('.shell>header'),viewport,roster])el.inert=true;
  if(!refresh){section.scrollTop=0;$('.panel [data-act=dismiss]').focus({preventScroll:true})}
 }
 function dismiss(){
  const open=!!pane;pane='';filter='';panel.hidden=$('.veil').hidden=true;section.replaceChildren();
  for(const el of [$('.shell>header'),viewport,roster])el.inert=false;
  if(open)(prevFocus?.isConnected?prevFocus:act('tray')).focus({preventScroll:true});
  prevFocus=null;
 }
 const stations=workstation({readWork,onSelect:(id,p)=>{mark();onSelect?.(id,p)},current:()=>({data,stopped})});
 function clearSelection(){
  if(!stations.selected)return;
  stations.clear();
  if(world){world.release();changed()}
 }
 function selectPerson(id,fixed=false){
  if(stopped||document.hidden||data?.hidden||!data?.people.some(p=>p.id===id))return false;
  if(pane)dismiss();
  // Mark the person or the desk where they are. The host's card is an overlay.
  if(world){world.focus(id,fixed);changed()}
  stations.select(id);return true;
 }
 // Keyboard focus only. Never selects, opens the card or moves the page.
 function focusPerson(id){
  if(stopped||document.hidden||pane)return false;
  const b=[...roster.querySelectorAll('.quick'),badges.get(id)].find(b=>b&&!b.hidden&&(b===badges.get(id)||b.dataset.person==='quick-'+id)&&b.getClientRects().length);
  b?.focus({preventScroll:true});return !!b&&root.activeElement===b;
 }
 // Only hand opaque identifiers back. No question, file access, or sending in the scene.
 function openFile(f,opener){
  if(stopped||data.hidden||!data.files.some(x=>x.key===f.key&&x.bot===f.bot&&x.chat===f.chat&&x.number===f.number))return;
  const {bot,chat,key,number}=f;
  clearSelection();onItem({bot,chat,key,number},opener);
 }
 function tasks(id,opener){
  const files=data.files.filter(f=>f.id===id);
  if(files.length===1)return openFile(files[0],opener);
  showTray(id);
 }
 function taskButton(p,cls='task-link'){
  const b=action(p.name+' 的待办 '+p.pending+' 件',()=>tasks(p.id,b));
  b.className=cls;b.dataset.person='task-'+p.id;b.textContent='待办 '+p.pending;
  return b;
 }
 function showTray(id='',refresh=false){
  const old=refresh?[...section.querySelectorAll('[data-item]')]:[];
  const anchor=old.find(b=>b.offsetTop+b.offsetHeight>section.scrollTop+section.offsetTop);
  const active=root.activeElement?.dataset.item,scroll=section.scrollTop,top=anchor?.offsetTop;
  const p=id&&data.people.find(p=>p.id===id&&p.pending);
  filter=p?p.id:'';
  const list=p?data.files.filter(f=>f.id===p.id):data.files;
  present('tray',p?p.name+' · 待办':'收件盘',refresh);
  if(p){
   const all=action('全部待办',()=>showTray());
   all.className='direct';all.textContent='全部待办';section.append(all);
  }
  const note=data.partial?'部分事项未能核实，只列出已确认的来件。':list.length?'共 '+list.length+' 件，点开即可在这里办理。':'收件盘里暂时没有待处理事项。';
  section.append(node('p','',note));
  const rows=new Map();
  for(const f of list){
   const b=action(f.name+' 事项 #'+f.number+' '+f.title+' '+qLabel(f),()=>openFile(f,b));
   b.dataset.item=f.key;rows.set(f.key,b);
   b.insertAdjacentHTML('afterbegin',svg('file','sheet'));const l=node('span','lines');
   l.append(node('b','',f.title),node('small','',f.name+' · 事项 #'+f.number));
   if(f.reply)l.append(node('small','receipt',f.reply));
   b.append(l,node('em','',qLabel(f)));b.insertAdjacentHTML('beforeend',svg('next'));section.append(b);
  }
  if(refresh){
   const next=rows.get(anchor?.dataset.item);
   section.scrollTop=scroll+(next?next.offsetTop-top:0);
   const at=old.findIndex(b=>b.dataset.item===active);
   if(active)(rows.get(active)||rows.get(list[Math.min(at,list.length-1)]?.key)||panel.querySelector('button')).focus({preventScroll:true});
  }
 }
 function focusItem(opener,key){
  const row=[...section.querySelectorAll('[data-item]')].find(b=>b.dataset.item===key);
  const person=opener?.dataset.person;
  const alt=person&&[...root.querySelectorAll('[data-person]')].find(b=>b.dataset.person===person&&!b.hidden);
  (row||(opener?.isConnected&&!opener.hidden&&opener)||alt||(pane?panel.querySelector('button'):act('tray'))).focus({preventScroll:true});
 }
 function notice(str){$('.notice').textContent=str;$('.notice').hidden=!str}
 function mask(head,copy){
  message.replaceChildren(node('strong','',head),node('span','',copy));
  if(failed&&!data.hidden){
   const b=action('打开收件盘办理待办',()=>showTray());
   b.className='desk-fallback';b.textContent='打开收件盘办理待办';message.append(b);
  }
  message.hidden=false;
 }
 // Every authorised Bot, always open. The same cards serve every width.
 function showRoster(){
  const scroll=roster.scrollTop,side=roster.scrollLeft,active=root.activeElement?.dataset.person;
  roster.replaceChildren();roster.hidden=!data.people.length;
  for(const p of data.people){
   const card=node('div','bot'),btn=action(p.name+' · '+stateLabel(p)+(p.pending?' · '+p.pending+' 件待处理':''),()=>selectPerson(p.id));
   btn.className='quick';btn.dataset.person='quick-'+p.id;btn.dataset.state=p.state;btn.title=p.name;btn.style.setProperty('--tint',colors[p.role]);
   const info=node('span','quickState');const [state,number]=known(p)?[p.paused?'已暂停':'进行中','×'+p.active]:[stateLabel(p),''];
   info.append(node('i','swatch'),node('small','',state));if(number)info.append(node('em','',number));
   btn.append(node('b','',p.name),info);card.append(btn);
   if(p.pending){const t=taskButton(p);t.replaceChildren();t.innerHTML=svg('folder');t.append(node('span','word','需要你'),node('span','',p.pending));card.append(t)}
   roster.append(card);
  }
  roster.scrollTop=scroll;roster.scrollLeft=side;
  if(active)[...roster.querySelectorAll('[data-person]')].find(b=>b.dataset.person===active)?.focus({preventScroll:true});
 }
 function mark(){
  for(const b of roster.querySelectorAll('.quick'))b.setAttribute('aria-pressed',String(!!stations.selected&&b.dataset.person==='quick-'+stations.selected));
 }
 function repaintBadges(){
  const focused=[...badges].find(([,b])=>b===root.activeElement)?.[0];
  signs.replaceChildren();badges.clear();areas.clear();
  for(const p of data.people){
   const b=action(p.name+' · '+stateLabel(p)+(p.pending?' · 需要你 '+p.pending+' 件':'')+(liveCrew(p)?' · 组员 '+liveCrew(p)+' 名':''),()=>selectPerson(p.id,true));
   b.className='sign';b.dataset.state=p.state;b.style.setProperty('--tint',colors[p.role]);
   b.append(node('i','swatch'),node('span','',p.name));
   // 三种数量各有文字，不只靠颜色区分。「需要你」排最前，用实底。
   const team=liveCrew(p),tally=node('span','tally');
   if(p.pending)tally.append(node('strong','need','需要你 '+p.pending));
   if(known(p))tally.append(node('b','doing','进行中 '+p.active));
   if(team)tally.append(node('i','team','组员 '+team));
   if(tally.childElementCount){b.append(tally);b.classList.toggle('waiting',!!p.pending)}
   if(p.state==='unknown'&&!known(p))b.append(node('sup','','?'));
   b.title=p.name+' · '+stateLabel(p)+(p.pending?' · '+p.pending+' 件待处理':'');badges.set(p.id,b);signs.append(b);
   if(p.pending){
    const v=taskButton(p,'sign visitor');v.hidden=true;
    v.prepend(node('span','',p.name));areas.set('visitor-'+p.id,v);signs.append(v);
   }
  }
  for(const [id,label] of Object.entries(roomNames)){
   const b=node('div','sign room'+(id==='chiefRoom'?' boss':''),label);areas.set(id,b);signs.append(b);
  }
  const b=action('打开收件盘',()=>showTray());b.className='sign pile';b.innerHTML=svg('folder');
  b.append(node('span','','待处理 '+(data.partial?'—':data.files.length)));
  areas.set('tray',b);signs.append(b);
 }
 // A sign steps back while a face or a cat passes behind it, and taps go through.
 const sizes=new WeakMap();
 function yieldTo(o){
  const r=o.scale*.52;
  for(const b of [...badges.values(),...areas.values()]){
   if(b.hidden||b===areas.get('tray')||b.classList.contains('visitor'))continue;
   let q=sizes.get(b);if(!q||q[2]!==lastSize){q=[b.offsetWidth/2,b.offsetHeight/2,lastSize];sizes.set(b,q)}
   const [x,y]=b.at,over=!b.classList.contains('chosen')&&o.bodies.some(([a,c,k])=>Math.abs(a-x)<q[0]+r*k&&Math.abs(c-y)<q[1]+r*k);
   if(b.over!==over){b.over=over;b.classList.toggle('soft',over)}
  }
 }
 let lastPitch=0,lastSize=0;
 function projectLabels(o){
  points=o;
  const f=Math.min(o.w<550?14:18,Math.max(o.w<600?11:12,o.scale*.218));
  if(lastPitch!==(lastPitch=Math.round(4.19*o.scale)-5))signs.style.setProperty('--pitch',lastPitch+'px');
  if(lastSize!==f){signs.style.setProperty('--sign',f+'px');lastSize=f}
  const set=(b,[x,y],show=true)=>{
   const margin=o.w<600?47:31;
   const hide=!(show&&x>margin&&x<o.w-margin&&y>15&&y<o.h-15);
   if(hide!==b.hidden){if(hide&&root.activeElement===b)act('back').focus({preventScroll:true});b.hidden=hide}
   b.at=[x,y];
   if(!b.hidden)b.style.transform='translate(-50%,-50%) translate('+Math.round(x)+'px,'+Math.round(y)+'px)';
  };
  for(const [id,b]of badges){
   const loc=o.locations.get(id);if(!loc)continue;
   const chosen=world.pin===id||world.follow===id;
   b.classList.toggle('chosen',chosen);
   set(b,loc.sign);
   const v=areas.get('visitor-'+id);
   if(v)set(v,[loc.top[0],loc.top[1]-12],loc.node==='visit'&&!loc.walking);
  }
  for(const [id,xy]of Object.entries(o.rooms))set(areas.get(id),xy);
  // Keep the inbox tag whole while its box stands at the edge of a narrow page.
  set(areas.get('tray'),[o.tray[0]<o.w?Math.min(o.tray[0],o.w-48):o.tray[0],o.tray[1]-(world.portrait?0:17)]);
  yieldTo(o);
 }
 let context=null;
 function halt(){cancelAnimationFrame(frame);clearTimeout(timer);frame=timer=0}
 function clearWorld(){
  halt();last=0;points=null;
  const old=world;world=context=null;
  // Cleanup must never block privacy teardown.
  try{old?.dispose()}catch{}
  signs.replaceChildren();badges.clear();areas.clear();
 }
 function stopScene(stage){
  if(failed||stopped)return;
  failed=true;clearWorld();
  const help='请点左上角返回聊天，再进办公室。收件盘和下方助手仍可使用。';
  mask(stage==='context'?'画面暂不可用':stage==='init'?'办公室画面未能启动':'办公室画面更新中断',help);
  stations.sync();
 }
 function remember(){
  preferences.tray=pane==='tray'?{filter,scroll:section.scrollTop}:null;
  if(!world||failed)return;
  // The page position only, never an identity.
  preferences.camera={...world.view,w:world.width,front:world.dims.front,fixed:true};
 }
 function restore(c){
  if(!c?.fixed||c.w!==world.width||c.front!==world.dims.front)return;
  const {x,y,scale}=c;Object.assign(world.view,{x,y,scale});Object.assign(world.goal,world.view);world.settle();world.moved=true;world.draw(0,reduce);
 }
 function setSnapshot(raw){
  if(stopped)return;
  const previous=data;data=project(raw,memory);
  const count=data.partial?'—':String(data.files.length);
  $('.count').textContent=count;$('.count').toggleAttribute('data-none',!data.files?.length);act('tray').setAttribute('aria-label','收件盘 '+count+' 份');
  const next=JSON.stringify(data);
  if(data.hidden){
   stations.clear();
   dismiss();clearWorld();roster.replaceChildren();roster.hidden=true;mask('连接中断','已隐藏办公室和收件内容，等待重新核对授权。');
   notice('');signature='';for(const b of root.querySelectorAll('.inbox,[data-act=motion]'))b.disabled=true;
   return;
  }
  if(next===signature){data=previous;return}
  for(const b of root.querySelectorAll('.inbox,[data-act=motion]'))b.disabled=false;
  signature=next;ticket++;
  if(pane==='tray')showTray(filter,true);
  showRoster();mark();
  notice(data.partial?'部分状态未知，收件盘可能不完整。':!data.people.length?'没有已授权助手，未设置工位。':'');
  stations.sync();
  if(failed)return;
  repaintBadges();
  if(prevFocus&&!prevFocus.isConnected)prevFocus=null;
  const first=!world;
  try{
   if(first){
    context=paper(canvas);
    if(!context)return stopScene('context');
    world=new World(canvas,projectLabels,context,()=>!!pane||!isHandling||!!isHandling());
    world.resize(viewport.clientWidth,viewport.clientHeight);
   }
   world.populate(data,reduce);
   if(first)restore(preferences.camera);
   message.hidden=true;changed();
  }catch{stopScene(!context?'context':first?'init':'update')}
 }
 // One timer decides when the next drawing is due, then one animation frame
 // paints it. Nothing is scheduled while hidden, still or in reduced motion.
 function move(now){
  frame=0;
  if(stopped||!world||document.hidden||!host.isConnected)return;
  try{world.draw(last?Math.min(.25,(now-last)/1000):0,reduce);last=now}catch{return stopScene('update')}
  if(reduce)return;
  timer=setTimeout(()=>{timer=0;if(!frame)frame=requestAnimationFrame(move)},Math.max(4,1000/world.fps-9));
 }
 function changed(){
  if(!world||document.hidden||stopped||frame)return;
  clearTimeout(timer);timer=0;frame=requestAnimationFrame(move);
 }
 function motion(){
  const b=act('motion');b.setAttribute('aria-pressed',String(reduce));b.title=reduce?'恢复动态效果':'减少动态效果';b.setAttribute('aria-label',b.title);
  b.innerHTML=svg(reduce?'play':'pause');
  halt();last=0;changed();
 }
 function close(){dispose();onClose()}
 on(root,'click',e=>{
  const v=e.target.closest('[data-act]')?.dataset.act;
  if(!v)return;
  if(v==='back')return close();
  if(v==='dismiss')return dismiss();
  if(v==='tray')return showTray();
  if(v==='motion'){preferences.reduce=reduce=!reduce;return motion()}
 });
 const fingers=new Map();
 let start=null,tap=false;
 const settle=()=>{if(world?.dragging){world.dragging=false;world.moved=true;changed()}};
 on(canvas,'pointerdown',e=>{
  if(!world)return;
  canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});start=fingers.size===1?{x:e.clientX,y:e.clientY,ticket}:null;
 });
 on(canvas,'pointermove',e=>{
  const prev=fingers.get(e.pointerId);if(!world||!prev)return;
  const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
  prev.x=e.clientX;prev.y=e.clientY;
  if(start&&Math.hypot(prev.x-start.x,prev.y-start.y)<5)return;
  start=null;
  // Two fingers belong to the browser's own accessibility zoom.
  if(fingers.size===1&&world.pan(dx,dy))world.dragging=true;
  changed();
 });
 on(canvas,'pointerup',e=>{
  fingers.delete(e.pointerId);settle();
  tap=!!start&&start.ticket===ticket;start=null;
 });
 // Act on the click, not the lift. A dialog opened during the lift would
 // receive the browser's own follow-up click on its backdrop and close again.
 on(canvas,'click',e=>{
  if(!tap||!world||!points)return;tap=false;
  const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  // Visible sheets first, then the box, a visitor's folder, people and desks.
  const file=world.fileAt(x,y);if(file)return openFile(file,canvas);
  if(world.trayAt(x,y))return showTray();
  const visiting=id=>{const pos=points.locations.get(id);return pos?.node==='visit'&&!pos.walking&&data.files.some(f=>f.id===id)};
  const hit=world.personAt(x,y);
  if(hit?.passive)return;
  if(hit)return !hit.desk&&visiting(hit.id)?tasks(hit.id,canvas):selectPerson(hit.id,hit.desk);
  // A small touch halo around the head assists users on narrow screens.
  let closest='',min=Infinity;
  for(const [id,pos]of points.locations){
   const d=Math.hypot(x-pos.head[0],y-pos.head[1]);if(d<min&&d<26){min=d;closest=id}
  }
  if(closest)return visiting(closest)?tasks(closest,canvas):selectPerson(closest);
 });
 on(canvas,'pointercancel',e=>{fingers.delete(e.pointerId);start=null;tap=false;settle()});
 on(canvas,'contextmenu',e=>e.preventDefault());
 // A wheel moves an overflowing page. Ctrl, Cmd and pinch stay with the browser.
 on(canvas,'wheel',e=>{
  if(e.ctrlKey||e.metaKey||!world)return;
  const k=e.deltaMode===1?16:e.deltaMode===2?200:1,x=e.shiftKey?e.deltaY:e.deltaX,y=e.shiftKey?0:e.deltaY;
  if(world.pan(-x*k,-y*k)){e.preventDefault();changed()}
 },{passive:false});
 on(root,'keydown',e=>{
  e.stopPropagation();
  if(e.key==='Escape'){e.preventDefault();return pane?dismiss():stations.selected?clearSelection():close()}
  if(!world||pane||e.target!==canvas)return;
  if(e.key==='Enter'&&world.pin){e.preventDefault();return selectPerson(world.pin,true)}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='Home')world.reset();
  else{
   const arr={ArrowUp:[0,62],ArrowDown:[0,-62],ArrowLeft:[62,0],ArrowRight:[-62,0]}[e.key];
   if(!arr)return;
   world.pan(...arr);
  }
  e.preventDefault();changed();
 });
 on(document,'visibilitychange',()=>{if(document.hidden)clearSelection();halt();last=0;if(!document.hidden)changed()});
 on(media,'change',()=>{reduce=preferences.reduce??media.matches;motion()});
 on(window,'pagehide',()=>dispose());
 on(canvas,'contextlost',e=>{e.preventDefault();halt()});
 on(canvas,'contextrestored',()=>{if(world){world.moved=true;last=0;changed()}});
 // Redraw in the same turn as the resize, so the picture never blinks. A new
 // width, or the window itself on a wide screen, is the only reason to refit.
 let shell=[innerWidth,innerHeight];
 const observer=new ResizeObserver(()=>{
  if(!world)return;
  const now=[innerWidth,innerHeight],grown=now[1]!==shell[1],typing=document.activeElement?.matches('input,textarea,[contenteditable]');
  const refit=grown&&viewport.clientWidth>=645&&!stations.selected&&!pane&&!typing&&!matchMedia('(pointer: coarse)').matches;shell=now;
  try{if(world.resize(viewport.clientWidth,viewport.clientHeight,refit))world.draw(0,reduce)}catch{stopScene('update')}
 });observer.observe(viewport);
 function dispose(){
  if(stopped)return;
  remember();stopped=true;stations.clear();events.abort();observer.disconnect();ticket++;clearWorld();root.replaceChildren();data=null;signature='';
 }
 motion();setSnapshot(snapshot);
 if(preferences.tray&&!data.hidden){showTray(preferences.tray.filter);section.scrollTop=preferences.tray.scroll}
 return {update:setSnapshot,dispose,focusItem,focusPerson,selectPerson,clearSelection,loadProgress:stations.load};
}
