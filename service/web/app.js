'use strict';
const $=id=>document.getElementById(id), small=matchMedia('(max-width:760px)');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colors=[['#527bf5','#4145b9'],['#25b5aa','#0c878d'],['#6586f3','#5352d6'],['#a17bf9','#7844d5'],['#519cff','#3661ea']];
const avatar=b=>{
 const tone=colors[b.icon]||colors[0];
 return `<span class="avatar" style="--from:${tone[0]};--to:${tone[1]}" aria-hidden="true">${esc(Array.from(b.name.trim())[0])}</span>`;
};
const ic=(cmd,glyph,label,cls='',size=19)=>`<button data-cmd="${cmd}" class="ic ${cls}" title="${esc(label)}" aria-label="${esc(label)}">${icon(glyph,size)}</button>`;
const btn=(cmd,label,cls='secondary',data='',disabled=false)=>`<button data-cmd="${cmd}" class="${cls}" data-id="${esc(data)}" ${disabled?'disabled':''}>${label}</button>`;
const badge=n=>n?`<span class="badge">${n}</span>`:'';
const hour=t=>!t?'':new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const day=t=>{const x=new Date();x.setHours(0,0,0,0);return t>=+x?'今天':t>=x-86400000?'昨天':'更早'};
const when=t=>!t?'':(day(t)==='更早'?new Date(t).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' ':day(t)==='昨天'?'昨天 ':'')+hour(t);
const dateNow=()=>Date.now(),id=()=>crypto.randomUUID();
const marker=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
let proof=sessionStorage.getItem('tab')||marker();sessionStorage.setItem('tab',proof);
let until=0,selection=null,savedBots=false,selectionNotice='';
const expandedBots=new Map(),previews=new WeakMap(),hashes=new WeakMap();
let session=false,busyLogin=false,bots=[],epoch=0,botId='',chatId='',itemId='',thread=null,record=null,screen='chat',tab='pending';
let lastService=0;
let activeFetch=false,more=null,tasksFromNew=false,online=true,revision=0,post=false,last=0,human=true,gen=0,drawn='',folded=false,drawer=false,pop='',modal=null,toastTimer;
const drafts=new Map(),lastChats=new Map(),decisions=new Map(),objects=new Map();
const bot=()=>bots.find(b=>b.key===botId),chat=()=>bot()?.chats.find(c=>c.key===chatId);
const pending=()=>bots.reduce((n,b)=>n+b.items.filter(i=>i.pending).length,0);
const context=()=>({bot:botId,chat:chatId,item:itemId,epoch});
const draftKey=()=>screen==='new'?'new-'+botId:chatId;
const draft=()=>{const k=draftKey();if(!drafts.has(k))drafts.set(k,{text:'',files:[]});return drafts.get(k)};
function notify(s){
 clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;
 toastTimer=setTimeout(()=>$('toast').hidden=true,3700);
}
function errorText(e){return e?.seen?e.message:'本机连接中断，请检查菜单栏服务状态。'}
async function api(action,values={},long=false){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),long?110000:30000);
 try{
  const r=await fetch('/api',{method:'POST',cache:'no-store',mode:'same-origin',referrerPolicy:'same-origin',signal:ctl.signal,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Orca-Tab':proof},body:JSON.stringify({...values,action,human})});
  human=false;
  if(r.ok&&['file','chatFile'].includes(action)&&r.headers.get('Content-Type')==='application/octet-stream'){lastService=dateNow();return r.blob()}
  const d=await r.json();
  if(!r.ok){
   if(r.status===401&&session)lock('登录已过期，请重新验证。');
   throw Object.assign(Error(d.message),{code:d.err,seen:true});
  }
  lastService=dateNow();return d;
 }catch(error){
  if(session&&!error.seen&&dateNow()-lastService>=45000)lock('本机连接中断，请从菜单栏重新打开。');
  throw error;
 }finally{clearTimeout(timer)}
}
function clearFiles(){photoObserver.disconnect();pendingPhotos.clear();for(const val of objects.values())if(val.url)URL.revokeObjectURL(val.url);objects.clear()}
function lock(msg=''){
 hideName();railHTML='';heldName=null;listReady='loading';savedScroll=0;workFolded=tasksFromNew=false;more=null;
 session=false;savedBots=false;selectionNotice='';revision++;gen++;drawer=false;pop='';bots=[];thread=record=null;botId=chatId=itemId='';epoch=0;post=false;screen='chat';
 for(const m of drafts.values())dropDraft(m);selection=null;expandedBots.clear();foldedTasks.clear();drafts.clear();decisions.clear();lastChats.clear();clearFiles();closeModal();
 $('shell').hidden=true;for(const k of ['rail','bar','dock','feed'])$(k).replaceChildren();
 sessionStorage.clear();proof=marker();sessionStorage.setItem('tab',proof);
 loginView(msg);
}

function loginView(msg='',verifying=false){
 $('gate').hidden=false;
 $('gate').innerHTML=`<article class="login"><div class="brand">${mark}<span>网页助手</span></div>
 <h1>${verifying?'正在验证…':'登录本机对话'}</h1>
 ${verifying?'':`<p>在 Mac 菜单栏选「打开本机网页并获取登录码」，输入弹窗中的一次性登录码。</p>
 <label for="pair">登录码</label>
 <input id="pair" type="password" autocomplete="off" maxlength="24" spellcheck="false" autocapitalize="none" aria-describedby="feedback">
 ${btn('login','登录','primary')}`}
 <p class="notice" id="feedback">${esc(msg)}</p><small>${icon('lock',15)}仅限本机 · 首次登录后选择助手</small></article>`;
 $('pair')?.focus();
}
async function authorize(){
 if(busyLogin)return;
 const code=$('pair')?.value.trim();
 if(!code)return loginView('请先输入登录码。');
 busyLogin=true;
 try{
  loginView('',true);const d=await api('verify',{code});until=d.until;await enter(true);
 }catch(e){if(!session)loginView(errorText(e));else notify(errorText(e))}
 finally{busyLogin=false}
}
async function boot(){
 try{
  const h=await api('hello');until=h.until;
  if(h.active)return enter(false);
  loginView();
 }catch{loginView('无法连接本机服务，请从菜单栏重新打开。')}
}
async function enter(fresh){
 session=true;gen++;online=true;lastService=last=dateNow();
 $('gate').hidden=true;$('gate').replaceChildren();$('shell').hidden=false;
 if(!fresh){
  botId=sessionStorage.getItem('bot')||'';chatId=sessionStorage.getItem('chat')||'';itemId=sessionStorage.getItem('item')||'';
  if(['new','tasks'].includes(sessionStorage.getItem('screen')))screen=sessionStorage.getItem('screen');
 }
 shell();await sync(true,true);
 if(fresh&&session&&online){
  if(!savedBots&&!bots.length)await manage();
  else if(selectionNotice)notify(selectionNotice);
 }
}
function remember(){
 if(!session)return;
 for(const [k,v]of Object.entries({bot:botId,chat:chatId,item:itemId,screen}))sessionStorage.setItem(k,v);
 if(botId&&chatId)lastChats.set(botId,chatId);
}
function select(b,c,request=''){
 botId=b?.key||'';const rows=b?.chats||[];
 const found=rows.find(x=>x.key===c)||rows.find(x=>x.key===lastChats.get(botId))||rows.find(x=>x.home&&!x.closed)||rows.find(x=>!x.closed)||rows[0];
 chatId=found?.key||'';
 const linked=(b?.items||[]).filter(i=>i.chat===chatId);
 itemId=linked.find(i=>i.key===request)?.key||linked.find(i=>i.pending)?.key||linked.find(i=>!i.done)?.key||linked[0]?.key||'';
 remember();
}
function navigate(b,c,item=''){
 revision++;drawer=false;pop='';screen='chat';thread=record=null;drawn='';closeModal();clearFiles();
 selection=null;select(b,c,item);expandedBots.set(botId,true);shell();revealHistory();sync(false,true);
}
function inbox(which='pending'){
 if(screen!=='tasks')tasksFromNew=screen==='new';
 revision++;drawer=false;pop='';tab=which;screen='tasks';closeModal();remember();shell();sync(true,true);
}
function adopt(snap){
 listReady='ready';
 const before=botId+chatId+itemId,prevChat=botId+chatId,wasReady=!!bot(),prevPaused=bot()?.paused,wasClosed=chat()?.closed;
 bots=snap.bots;epoch=snap.epoch;savedBots=!!snap.saved;selectionNotice=snap.notice||'';
 if(screen==='new'&&bots.length){
  botId=(bot()||bots.find(x=>!x.paused)||bots[0]).key;chatId=itemId='';remember();
 }else{if(screen==='new')screen='chat';select(bot()||bots[0],chatId,itemId)}
 if(!expandedBots.size&&botId)for(const b of bots)expandedBots.set(b.key,b.key===botId);

 if(before!==botId+chatId+itemId||wasReady!==!!bot()||prevPaused!==bot()?.paused||wasClosed!==chat()?.closed){record=thread=null;drawn='';clearFiles();closeModal();if(prevChat!==botId+chatId||wasReady!==!!bot()||prevPaused!==bot()?.paused||wasClosed!==chat()?.closed)compose()}
}
async function sync(full=false,scroll=false){
 if(!session)return;
 if(activeFetch){more={scroll:scroll||!!more?.scroll};return}
 activeFetch=true;const now=revision;let readingList=full||!online;
 try{
  if(full||!online){
   const snap=await api('snapshot');if(now!==revision||!session)return;
   if(inspection())return;
   adopt(snap);last=dateNow();readingList=false;
  }
  const c=chat();
  if(c&&screen==='chat'){
   const where=context();
   const [t,i]=await Promise.all([api('chat',where),itemId?api('item',where):null]);
   if(now!==revision||!session)return;
   if(inspection())return;
   if(record&&i&&record.stamp!==i.stamp){
    if(modal?.type==='decision'||modal?.type==='gallery'){closeModal();notify('原事项已更新，请重新核对。')}
    clearFiles();
   }
   // 已随会话读到的新状态直接用于侧栏，无需再等整批刷新。
   if(i&&i.key===where.item)mergeItem(bot()?.items.find(row=>row.key===i.key&&row.chat===where.chat),i);
   thread=t;record=i;
  }
  if(now!==revision||!session)return;
  if(!online){online=true;compose()}
  if(!modal)rail();
  if(!$('dock').childElementCount&&screen==='chat')compose();
  topbar();paint(scroll);updateSend();if(screen==='chat')hydrate();
 }catch(e){
  if(!session||now!==revision)return;
  if(['denied','stale','access','runtime'].includes(e.code)){
   record=thread=null;closeModal();clearFiles();drawn='';itemId='';last=0;bots=[];
   for(const k of ['rail','bar','feed','dock'])$(k).replaceChildren();
  }
  if(readingList||!bots.length)listReady='failed';
  online=false;rail();topbar();updateSend();
  if(screen==='tasks')paint(false);
  else if(!thread||!$('feed').childElementCount)$('feed').innerHTML=empty(errorText(e),'retry','重新连接');
 }finally{activeFetch=false;if(more){const next=more;more=null;sync(true,next.scroll)}}
}
// “进行中”与助手树来自同一份经服务端授权的快照，沿用页面的刷新节奏。
let listReady='loading',workFolded=false,savedScroll=0,railHTML='';
const listsComplete=()=>listReady==='ready'&&!bots.some(b=>b.itemsFailed);
const byUpdate=(a,b)=>b.when-a.when||b.number-a.number||a.key.localeCompare(b.key);
const workRows=()=>bots.flatMap(b=>b.items.filter(i=>i.working===true).map(i=>({...i,b}))).sort(byUpdate);
const workHeading=()=>icon('working',20)+'<span>进行中</span>';
function workPanel(rows){
 const count=rows.length;
 if(!listsComplete()){
  const loading=listReady==='loading';
  return `<section class="work-section quiet">${loading?
   `<div class="work-heading">${workHeading()}<small role="status">正在加载…</small></div>`:
   `<button class="work-heading retry" data-cmd="retry" aria-label="进行中未完整加载，点击重试">${workHeading()}<small>加载失败 · 重试</small></button>`}</section>`;
 }
 const heading=workHeading()+`<span class="work-count">${count}</span>`;
 if(!count)return `<section class="work-section quiet"><div class="work-heading" aria-label="进行中 0 项">${heading}</div></section>`;
 const items=rows.slice(0,3).map(i=>`<button data-cmd="inspect" class="work-item" data-id="${i.key}" data-bot="${i.b.key}" data-chat="${i.chat}" aria-label="${esc(i.title)}，${esc(i.b.name)}，查看详情">
  <span class="ellipsis nav-title">${esc(i.title)}</span><small>${esc(i.b.name)}</small></button>`).join('');
 return `<section class="work-section">
  <button data-cmd="workToggle" class="work-heading" aria-expanded="${!workFolded}" aria-controls="workItems" aria-label="进行中，${count} 项">${heading}${icon(workFolded?'right':'down',16)}</button>
  <div id="workItems" ${workFolded?'hidden':''}>${items}${count>3?btn('workList','查看全部'+icon('right',14),'work-more'):''}</div></section>`;
}
function channelTree(b){
 const expanded=expandedBots.has(b.key)?expandedBots.get(b.key):b.key===botId;
 const days=new Map(),unread=new Set(b.items.filter(i=>i.pending).map(i=>i.chat));
 for(const x of b.chats.slice().sort((x,y)=>y.at-x.at)){
  const dt=new Date(x.at);
  const date=!x.at?'日期未知':day(x.at)==='更早'?dt.toLocaleDateString('zh-CN',{month:'long',day:'numeric',...(dt.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})}):day(x.at);
  if(!days.has(date))days.set(date,[]);
  days.get(date).push(x);
 }
 const content=Array.from(days,([date,rows])=>`<section class="day-group"><h3>${esc(date)}</h3>`+rows.map(x=>{
  const chosen=screen==='chat'&&x.key===chatId&&b.key===botId;
  const hint=x.closed?'，已关闭':unread.has(x.key)?'，有待处理事项':'';
  return `<button class="row ${chosen?'selected':''} ${x.closed?'closed':''}" data-cmd="history" data-id="${x.key}" data-bot="${b.key}" aria-label="${esc(x.title+hint)}" ${chosen?'aria-current="page"':''}>
   <span class="ellipsis nav-title">${esc(x.title)}</span><span class="rail-mark" aria-hidden="true">${x.closed?icon('lock',14):unread.has(x.key)?'<i class="marker"></i>':''}</span>
  </button>`;
 }).join('')+'</section>').join('');
 return `<section class="channel"><button data-cmd="group" class="group" aria-expanded="${expanded}" aria-controls="day-${b.key}" data-id="${b.key}">${avatar(b)}<b class="ellipsis">${esc(b.name)}</b>${!expanded&&unread.size?'<i class="marker"></i>':''}${icon(expanded?'down':'right',16)}</button><div class="days" id="day-${b.key}" ${expanded?'':'hidden'}>${content||'<span class="group-empty">暂无对话</span>'}</div></section>`;
}
const navKey=el=>el?.dataset.cmd?[el.dataset.cmd,el.dataset.id||''].join('/'):'';
function rail(){
 const el=$('rail'),shell=$('shell'),compact=folded&&!small.matches;
 const box=el.querySelector('.history'),priorFold=shell.classList.contains('fold');
 if(box&&!priorFold)savedScroll=box.scrollTop;
 shell.classList.toggle('fold',compact);shell.classList.toggle('open',drawer&&small.matches);
 $('curtain').hidden=!drawer||!small.matches;el.inert=small.matches&&!drawer;
 document.querySelector('main').inert=drawer&&small.matches;
 const progress=workRows(),total=listsComplete()?progress.length:null,count=listsComplete()?pending():null;
 const html=`<div class="mast"><div class="brand">${mark}<span>网页助手</span></div>${ic('fold',small.matches?'close':'panel',small.matches?'关闭侧栏':compact?'展开侧栏':'收起侧栏','',20)}</div>
 <nav><button class="nav new" title="新对话" data-cmd="new">${icon('write',19)}<span class="nav-txt">新对话</span><kbd>⌘ K</kbd></button>
 <button class="nav need ${screen==='tasks'&&tab!=='ongoing'?'selected':''}" data-cmd="tasks" title="需要你" aria-label="需要你${count===null?'':'，'+count+' 件待处理'}">${icon('inbox',20)}<span class="nav-txt">需要你</span>${badge(count)}</button>
 ${compact?`<button class="nav work-shortcut ${screen==='tasks'&&tab==='ongoing'?'selected':''}" data-cmd="workList" title="查看进行中" aria-label="进行中${total==null?'':'，'+total+' 项'}">${icon('working',20)}${badge(total)}</button>`:''}</nav>
 <div class="history">${compact?'':workPanel(progress)+bots.map(channelTree).join('')}</div>
 <footer><button data-cmd="manage" title="管理助手" class="nav">${icon('tune',20)}<span class="nav-txt">管理助手</span></button>
 <button class="mobile-reset" data-cmd="logout">${icon('back',16)} 退出登录</button></footer>`;
 if(box&&railHTML===html){if(el.inert)hideName();return}
 const focus=el.contains(document.activeElement)?navKey(document.activeElement):'';
 // 列表上方增删事项时，用第一个仍然可见的会话作为锚点。位于顶部则展示最新内容。
 let anchor='',offset=0;
 if(box&&savedScroll>2&&!priorFold&&!compact){
  const top=box.getBoundingClientRect().top;
  const visible=[...box.querySelectorAll('.group,.row,.work-item')].find(n=>n.getBoundingClientRect().bottom>top+1);
  if(visible){anchor=navKey(visible);offset=visible.getBoundingClientRect().top-top}
 }
 hideName();railHTML=html;el.innerHTML=html;
 const list=el.querySelector('.history'),buttons=focus||anchor?[...el.querySelectorAll('button')]:[];
 const anchored=anchor&&buttons.find(n=>navKey(n)===anchor);
 if(!compact)list.scrollTop=anchored?.offsetHeight?anchored.getBoundingClientRect().top-list.getBoundingClientRect().top-offset:savedScroll;
 if(focus&&!el.inert)buttons.find(n=>navKey(n)===focus&&n.offsetHeight)?.focus({preventScroll:true});
}
function revealHistory(){
 const node=$('rail').querySelector('[aria-current="page"]');
 if(node&&(!small.matches||drawer))node.scrollIntoView({block:'nearest'});
}

// 名称始终以单行排版，键盘聚焦、鼠标停留或长按触屏可读全名。
let nameTimer=0,press=null,heldName=null;
function hideName(){
 clearTimeout(nameTimer);press=null;$('railName')?.remove();
}
function showName(button){
 const title=button?.querySelector('.nav-title');
 if(!title||!button.isConnected||!title.clientWidth||title.scrollWidth<=title.clientWidth)return false;
 $('railName')?.remove();
 const tip=document.createElement('div');tip.id='railName';tip.textContent=title.textContent;
 tip.setAttribute('role','tooltip');$('rail').append(tip);
 const rail=$('rail').getBoundingClientRect(),rect=button.getBoundingClientRect();
 const y=rect.bottom-rail.top+4,h=tip.offsetHeight;
 tip.style.top=Math.max(4,y+h+8<rail.height?y:rect.top-rail.top-h-4)+'px';
 return true;
}
const navTarget=e=>e.target.closest('button:is(.row,.work-item)');
$('rail').addEventListener('pointerover',e=>{
 const b=navTarget(e);if(!b||e.pointerType!=='mouse'||b.contains(e.relatedTarget))return;
 hideName();nameTimer=setTimeout(()=>showName(b),480);
});
$('rail').addEventListener('pointerout',e=>{
 const b=navTarget(e);if(e.pointerType==='mouse'&&b&&!b.contains(e.relatedTarget))hideName();
});
$('rail').addEventListener('focusin',e=>{const b=navTarget(e);if(b?.matches(':focus-visible'))showName(b)});
$('rail').addEventListener('focusout',hideName);
$('rail').addEventListener('pointerdown',e=>{
 hideName();heldName=null;const b=navTarget(e);if(!b||e.pointerType==='mouse')return;
 press={x:e.clientX,y:e.clientY};
 nameTimer=setTimeout(()=>{if(showName(b))heldName=b},490);
},{passive:true});
$('rail').addEventListener('pointermove',e=>{if(press&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>9)hideName()},{passive:true});
$('rail').addEventListener('pointerup',()=>{
 clearTimeout(nameTimer);press=null;
 if(heldName)nameTimer=setTimeout(hideName,3000);
},{passive:true});
$('rail').addEventListener('contextmenu',e=>{if(navTarget(e)&&press)e.preventDefault()});
$('rail').addEventListener('pointercancel',hideName);
$('rail').addEventListener('scroll',hideName,true);
$('rail').addEventListener('click',e=>{
 if(heldName&&heldName===navTarget(e)&&e.detail){heldName=null;e.preventDefault();e.stopPropagation()}
 else hideName();
},true);


function topbar(){
 const c=chat(),inbox=screen==='tasks';
 $('bar').innerHTML=`${inbox?ic('back','back','返回对话','return'):ic('drawer','menu','打开侧栏','phone',22)}
 <h1 class="ellipsis">${esc(inbox?(tab==='pending'?'需要你':'全部事项'):screen==='new'?'新对话':c?.title||'Orca')}</h1>
 ${!online?btn('retry','离线 · 重连','reconnect'):''}
 <div class="meta"><span class="mode">仅本机</span><button class="reset" data-cmd="logout">${icon('lock',16)}退出登录</button></div>
 ${inbox?ic('manage','tune','管理助手','phone',21):`<button type="button" data-cmd="tasks" class="ic phone mini-need" aria-label="需要你${listsComplete()?'，'+pending()+' 件待处理':''}">${icon('inbox',22)}${listsComplete()?badge(pending()):''}</button>`}`;
}
function empty(text,cmd,label){
 return `<div class="empty">${icon('inbox',35)}<p>${esc(text)}</p>${cmd?btn(cmd,label,'secondary'):''}</div>`;
}
const foldedTasks=new Set();
function requests(){
 const status=i=>i.pending?'pending':i.working?'ongoing':i.done?'done':'other';
 const tabs=[['pending','待处理'],['ongoing','进行中'],['done','已结束']];
 const totals={pending:0,ongoing:0,done:0,other:0};
 const groups=bots.map(b=>{
  const items=b.items.filter(i=>{const k=status(i);totals[k]++;return k===tab}).sort(byUpdate);
  if(!items.length)return '';
  const open=!foldedTasks.has(tab+b.key);
  const name=esc(b.name);
  return `<section class="taskgroup" aria-label="${name}">
    <h2><button data-cmd="collapseTasks" data-id="${b.key}" aria-expanded="${open}" aria-controls="rows-${b.key}">
      ${avatar(b)}<span>${name}</span><small>${items.length}</small>${icon('down',17)}</button></h2>
    <div class="taskrows" id="rows-${b.key}" ${open?'':'hidden'}>
    ${items.map(i=>`<button class="taskrow" data-cmd="${tab==='ongoing'?'inspect':'origin'}" data-id="${i.key}" data-bot="${b.key}" data-chat="${i.chat}">
     <span class="taskinfo"><strong>${esc(i.title)}</strong><span class="line"><i class="type">${esc(i.pending?i.kind:i.state)}</i>事项 #${i.number}</span></span>
     <time>${when(i.when)}</time>${icon('right',18)}</button>`).join('')}
    </div></section>`;
 }).join('');
 if(totals.other||tab==='other')tabs.splice(2,0,['other','其他']);
 const ready=listsComplete();
 const note=ready?'':listReady==='loading'?'<p class="sub list-issue">正在加载事项…</p>':
  `<div class="list-issue">未能完整加载，暂不显示总数。${btn('retry','重试','text-action')}</div>`;
 return `<section class="thread requests"><div class="tabs${tabs.length>3?' four':''}">
 ${tabs.map(([k,s])=>`<button data-cmd="tab" data-id="${k}" aria-pressed="${k===tab}">${s}<span>${ready?totals[k]:'—'}</span></button>`).join('')}</div>
 ${note}${tab==='other'?'<p class="sub list-issue">包括等待中、已计划和稍后提醒的事项。</p>':''}
 ${groups||(ready?empty(tab==='ongoing'?'暂时没有进行中的事项':'这里暂时没有事项','back','返回对话'):'')}
 <p class="limits">按助手显示进行中和待处理事项，其他记录取最近 100 项。</p></section>`;
}
function collapseTasks(button,k){
 const rows=$('rows-'+k);
 if(!rows||screen!=='tasks')return;
 rows.hidden=!rows.hidden;button.setAttribute('aria-expanded',String(!rows.hidden));
 if(rows.hidden)foldedTasks.add(tab+k);else foldedTasks.delete(tab+k);
}

function inlineMd(s,depth=0){
 if(depth>3)return esc(s);
 const re=/\x60([^\x60\n]{1,2000})\x60|\[([^\]\n]{1,400})\]\(<?(https?:\/\/(?:[^\s<>()]|\([^\s<>()]{0,300}\)){1,2048})>?(?:[ \t]+"[^"\n]{0,200}")?\)|\*\*([^*\n]{1,1200})\*\*|__(.+?)__|https?:\/\/[^\s<>"\x60，。；！？【】（）]{1,2048}/gi;
 const link=(label,url)=>publicHref(url)?`<button type="button" class="outlink" data-cmd="url" data-id="${esc(url)}" title="${esc(url)}">${esc(label)}</button>`:esc(label)+' [网址受限]';
 let o='',i=0;
 for(const m of s.matchAll(re)){
  o+=esc(s.slice(i,m.index));i=m.index+m[0].length;
  if(m[1])o+='<code>'+esc(m[1])+'</code>';
  else if(m[2])o+=link(m[2],m[3]);
  else if(m[4]||m[5])o+='<strong>'+inlineMd(m[4]||m[5],depth+1)+'</strong>';
  else{
   const url=m[0].replace(/[.,;!?*)\]]+$/,'');
   o+=link(url,url)+esc(m[0].slice(url.length));
  }
 }
 return o+esc(s.slice(i));
}
function rich(text){
 const lines=String(text||'').slice(0,50000).replace(/\r\n?/g,'\n').split('\n'),out=[];
 const cells=s=>s.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim());
 const bullet=/^(\s{0,10})([-+*•]|\d{1,4}[.)、])\s+(.+)$/;
 const fence=/^\s*(?:\x60\x60\x60|~~~)/;
 for(let i=0;i<lines.length;){
  const l=lines[i++];
  if(!l.trim())continue;
  if(fence.test(l)){
   const a=[];while(i<lines.length&&!fence.test(lines[i]))a.push(lines[i++]);i++;
   out.push('<pre class="codeblock">'+esc(a.join('\n'))+'</pre>');
  }else if(l.includes('|')&&lines[i]?.includes('|')&&cells(lines[i]).every(s=>/^:?-{2,}:?$/.test(s))){
   const rows=[cells(l)];i++;while(i<lines.length&&lines[i].includes('|'))rows.push(cells(lines[i++]));
   out.push('<div class="tablebox"><table>'+rows.map((row,j)=>'<tr>'+row.map(cell=>j?'<td>'+inlineMd(cell)+'</td>':'<th>'+inlineMd(cell)+'</th>').join('')+'</tr>').join('')+'</table></div>');
  }else if(/^#{1,6}\s/.test(l))out.push('<h3>'+inlineMd(l.replace(/^#+\s+/,''))+'</h3>');
  else if(bullet.test(l)){
   const first=l.match(bullet),ordered=/^\d/.test(first[2]),tag=ordered?'ol':'ul';
   let body='',m=first;
   while(m){
    body+='<li'+(m[1].length>=2?' class="indent"':'')+'>'+inlineMd(m[3])+'</li>';
    m=lines[i]?.match(bullet);if(!m||/^\d/.test(m[2])!==ordered)break;i++;
   }
   out.push('<'+tag+(ordered?' start="'+parseInt(first[2],10)+'"':'')+' class="prose">'+body+'</'+tag+'>');
  }else if(/^>\s?/.test(l)){
   const a=[l.replace(/^>\s?/,'')];while(lines[i]?.startsWith('>'))a.push(lines[i++].replace(/^>\s?/,''));
   out.push('<blockquote>'+a.map(s=>inlineMd(s)).join('<br>')+'</blockquote>');
  }else{
   const a=[l];while(i<lines.length&&lines[i].trim()&&!bullet.test(lines[i])&&!fence.test(lines[i])&&!/^(?:>|#{1,6}\s)/.test(lines[i])&&!lines[i+1]?.match(/^\s*\|?\s*:?-{2,}\s*\|/))a.push(lines[i++]);
   out.push('<p class="prose">'+a.map(s=>inlineMd(s)).join('<br>')+'</p>');
  }
 }
 return out.join('');
}
function inspectLink(url){
 if(!publicHref(url))return notify('此地址不支持打开。');
 openModal('url','查看网址',`<p class="hint">请核对网址后再打开。外部网站将使用浏览器自身的登录状态。</p><p class="address" dir="ltr">${esc(url)}</p>`,
 btn('copyUrl','复制网址','secondary',url)+`<a class="primary visit" href="${esc(url)}" target="_blank" rel="noreferrer noopener nofollow" referrerpolicy="no-referrer">在新标签页打开${icon('up',16)}</a>`);
}
async function copyAddress(url){
 if(!publicHref(url))return;
 try{await navigator.clipboard.writeText(url);$('modal').querySelector('.hint').textContent='网址已复制。'}catch{
  const r=document.createRange();r.selectNodeContents($('modal').querySelector('.address'));getSelection().removeAllRanges();getSelection().addRange(r);
  $('modal').querySelector('.hint').textContent='请复制已选中的完整网址。';
 }
}


function assistant(contents,time,cls=''){
 return `<article class="assistant ${cls}"><div class="author">${avatar(bot())}<b>${esc(bot().name)}</b><time>${when(time)}</time></div><div class="copy">${contents}</div></article>`;
}
function sendState(){
 const r=thread?.receipt;
 if(!r||r.status==='success')return thread?.busy?'<p class="waiting live">正在处理…</p>':'';
 return `<div class="send-state">${icon('clock',16)}${esc(r.label)}${r.checkable?btn('replay','核对收件','secondary',r.id):r.retryable?btn('redo','重试此条','secondary',r.id):''}</div>`;
}
function taskBar(){
 const rows=bot()?.items.filter(i=>i.chat===chatId)||[];
 return rows.length>1?`<div class="related">${rows.map(i=>btn('related',esc(i.state+' · '+i.title),'ellipsis '+(itemId===i.key?'on':''),i.key)).join('')}</div>`:'';
}
function matchPictures(v){
 // 图片顺序不是答案依据，只有原题和文件名逐一对应时才启用快速选择。
 const q=v.q?.questions,pics=v.files.filter(f=>f.image);
 if(!v.pending||pics.some(f=>!f.onQuestion)||q?.length!==1||q[0].multi||!pics.length||q[0].options.length!==pics.length)return null;
 const stem=name=>name.replace(/\.[^.]+$/,'').trim();
 const series=name=>/^([A-Z])(?:[\s_.、-]|款|$)/.exec(name)?.[1];
 const idx=pics.map(f=>{
  const choices=q[0].options.map((o,i)=>({label:o.label,i})).filter(({label})=>label===f.name||label===stem(f.name)||series(f.name)&&series(f.name)===series(label));
  return choices.length===1?choices[0].i:-1;
 });
 return !idx.includes(-1)&&new Set(idx).size===idx.length?new Map(pics.map((f,j)=>[f.id,idx[j]])):null;
}
function selectPicture(file,open=false){
 const v=record,i=matchPictures(v)?.get(file);
 if(i!==undefined){
  const a=decisions.get(v.stamp)||{answers:[{picks:[],text:''}],note:''};
  a.answers[0].picks=!open&&a.answers[0].picks.includes(i)?[]:[i];
  decisions.set(v.stamp,a);drawn='';paint();
 }
 if(open||i===undefined)decide();
}

function thumb(f,compact=false){
 const url=objects.get(f.id)?.url;
 return `<span data-photo="${f.id}" class="photo${compact?' compact':''}">${url?`<img decoding="async" src="${url}" alt="${esc(f.name)}">`:`<span class="loading">${icon('gallery',21)}<small>载入中</small></span>`}</span>`;
}
const missingLabel=n=>n?`<div class="missing">${icon('gallery',16)}<span>${n} 件附件缺少有效来源、已变化或不在安全范围。可请助手用原事项重新附上文件。</span></div>`:'';
function fileList(v,compact=false){
 const pics=v.files.filter(f=>f.image),named=v.files.filter(f=>!f.image),mapped=compact?null:matchPictures(v);
 const grid=pics.map(f=>{
  const i=mapped?.get(f.id),selectable=i!==undefined;
  const on=selectable&&decisions.get(v.stamp)?.answers[0]?.picks.includes(i);
  const caption=selectable?`<i class="radio">${on?icon('check',13):''}</i><span class="ellipsis">${esc(v.q.questions[0].options[i].label)}</span>`:esc(f.name);
  return `<div class="art ${on?'chosen':''}"><button class="picture" data-cmd="view" data-id="${f.id}" title="${esc(f.name)}" aria-label="放大${esc(f.name)}">
   ${thumb(f,compact)}<i>${icon('zoom',18)}</i></button>
   ${compact?'':btn(selectable?'selectPicture':'view',caption,'caption ellipsis'+(selectable?' choice-pic':''),f.id)}</div>`;
 }).join('');
 return (grid?`<div class="posters ${compact?'strip ':''}count${Math.min(4,pics.length)}">${grid}</div>`:'')+
 named.map(f=>`<button data-cmd="preview" data-id="${f.id}" class="file"><i class="f-icon">${icon(f.mime==='text/html'?'web':'paper',20)}</i><span><b class="ellipsis">${esc(f.name)}</b><small>${Math.ceil(f.size/1024)} KB</small></span><em>查看</em>${icon('right',15)}</button>`).join('')+missingLabel(v.missing);
}
const precise=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
function info(v){
 if(v.waiting)return (v.reason||'原事项未提供等待原因。')+(v.wake?'　预计唤醒时间 '+precise(v.wake)+'。':'')+' 当前无需你回复。';
 if(v.snooze)return '已暂缓至 '+precise(v.snooze)+'。';
 if(v.pending)return v.q?'请核对原题后答复。':'原事项标记为需要你，未提供可在此整理的题目。';
 if(v.done)return v.note||'事项已结束。';
 if(v.working){
  const p=v.progress;
  if(!p)return '原事项暂未提供可量化的子任务进度。';
  if(p.done===p.total)return '已完成全部关联子任务，原事项仍在进行中。';
  return p.working?'有 '+p.working+' 个子任务正在进行。':'原事项仍在进行中。';
 }
 return '目前没有需要你回复的问题。';
}
function progressView(p){
 return p?`<div class="progress"><strong>子任务完成进度<span>${p.done}/${p.total}</span></strong><progress value="${p.done}" max="${p.total}"></progress>${p.failed?`<p>其中 ${p.failed} 项未完成</p>`:''}</div>`:'';
}
const stateLabel=v=>`<span class="waiting">${icon(v.working?'working':v.pending||v.waiting?'clock':'paper',17)}${esc(v.state)}</span>`;
const decideBtn=v=>v.pending&&v.q?btn('decide',v.delivery?(decisions.has(v.stamp)?'查看草稿':'整理草稿'):v.replyReason?'整理答复':'回复问题',v.delivery?'secondary':'primary'):'';
function itemBlock(){
 const v=record;if(!v)return '';
 const title=`<h3>${esc(v.title)} <small>#${v.number}</small></h3>`;
 const original=v.q?rich(compactQuestion(v.q)||v.q.questions[0]?.title||'请确认这项工作。'):v.waiting?'':rich(v.note||v.description||'');
 const decision=`<div class="decision" id="decision"><div class="status-line">${stateLabel(v)}
 ${v.files.filter(f=>f.image).length>1?btn('pair',icon('compare',16)+'对比查看','side-action'):''}
 ${btn('details','查看详情','secondary')}${decideBtn(v)}</div>
 ${priorInfo(v)}${v.waiting||v.snooze||v.pending&&!v.q?`<p class="reason">${esc(info(v))}</p>`:''}
 </div>`;
 return assistant(title+original+progressView(v.progress)+fileList(v)+decision,v.when,'linked');
}
// 侧栏详情独立于正在编写的对话。只有「回到原会话」才改变聊天目标。
function inspection(){
 return modal?.inspection||parents.find(x=>x.modal.inspection)?.modal.inspection;
}
function inspectWork(target,key){
 const b=bots.find(x=>x.key===target.dataset.bot),c=b?.chats.find(x=>x.key===target.dataset.chat);
 const row=b?.items.find(i=>i.key===key&&i.chat===c?.key&&i.working);
 if(!row||!c){notify('事项已更新，请重新选择。');return sync(true,false)}
 return details({ctx:{bot:b.key,chat:c.key,item:row.key,epoch},b,c,row});
}
function mergeItem(row,v){
 if(!row)return false;
 const fields=['pending','state','title','when','working','done','waiting','snooze','kind'];
 if(!fields.some(k=>row[k]!==v[k]))return false;
 for(const k of fields)row[k]=v[k];
 return true;
}
function applyDetail(target,v){
 const b=bots.find(x=>x.key===target.ctx.bot);
 const row=b?.items.find(x=>x.key===v.key&&x.chat===target.ctx.chat);
 if(!row||target.ctx.epoch!==epoch)throw {code:'access'};
 const changed=mergeItem(row,v);
 if(changed){last=0;rail();topbar()}
 if(record?.key===v.key)record=v;
 if(changed||record?.key===v.key)paint(false);
}
function returnToTask(target){
 const {ctx}=target,b=bots.find(x=>x.key===ctx.bot);
 if(epoch!==ctx.epoch||!b?.chats.some(c=>c.key===ctx.chat)||!b.items.some(i=>i.key===ctx.item&&i.chat===ctx.chat))return invalidate({code:'access'});
 navigate(b,ctx.chat,ctx.item);
}
async function details(target=inspection(),auto=false){
 const old=target?.record||target?.row||record,at=revision;
 if(!old||target?.loading)return;
 if(target)target.loading=true;
 const again=modal?.type==='details'&&modal.stamp;
 const sc=again?$('modal').querySelector('.inside').scrollTop:0;
 if(!again){
  openModal('details','事项 #'+old.number,'<p class="sub">正在核对原事项…</p>');
  modal.inspection=target;
 }
 const view=modal;
 try{
  const v=await api('item',target?.ctx||context());
  if(at!==revision||modal!==view||!session)return;
  if(v.key!==old.key||v.number!==old.number)throw {code:'denied'};
  if(target){
   if(auto&&old.stamp===v.stamp&&old.when===v.when&&old.state===v.state&&old.pending===v.pending&&JSON.stringify(old.files)===JSON.stringify(v.files))return;
   target.record=v;applyDetail(target,v);
  }else{
   if(v.stamp!==old.stamp){clearFiles();last=0}
   record=v;paint(false);
  }
  const owner=target?.b||bot(),channel=target?.c||chat();
  const section=(s,h)=>h?`<section><h3>${s}</h3>${h}</section>`:'';
  const body=`<div class="inspector">
   <h2>${esc(v.title)}</h2><div class="by">${esc(owner.name)} · ${esc(channel?.title)}${v.when?' · '+precise(v.when):''}</div>
   <div class="now">${stateLabel(v)}${rich(info(v))}${priorInfo(v)}</div>${progressView(v.progress)}
   ${section('原题',v.q?rich(v.q.text):'')}
   ${section('事项说明',rich(v.description))}
   ${section('完成条件',rich(v.doneMeans))}
   ${section('成果与附件',fileList(v,!!target)+(v.links||[]).map(u=>btn('url',esc(u),'link-out',u)).join('')||'<p class="sub">暂无已关联的交付记录。</p>')}
   ${section('事项记录',(v.earlier?'<small>最近 60 条可核实记录</small>':'')+v.events.slice().reverse().map(e=>`<div class="log"><small>${e.me?'本人':esc(owner.name)}　${when(e.when)}</small>${rich(e.text)}</div>`).join('')||'<p class="sub">尚未提供更多记录。</p>')}
  </div>`;
  const foot=btn('details','刷新','text-action')+btn('originHere','回到原会话',target?'primary':'secondary')+(target?'':decideBtn(v));
  openModal('details','事项详情 · #'+v.number,body,foot);
  modal.stamp=v.stamp;modal.inspection=target;
  if(sc)$('modal').querySelector('.inside').scrollTop=sc;
  hydrate();
 }catch(e){
  if(at!==revision||modal!==view||!session)return;
  if(['denied','access','stale','runtime'].includes(e.code))return invalidate(e);
  openModal('details','未能读取事项',`<p class="sub">${esc(errorText(e))}</p>`,btn('close','关闭')+btn('details','重试','primary'));
  modal.inspection=target;
 }finally{if(target)target.loading=false}
}

function messageForFile(id){return thread?.entries.find(row=>row.files?.some(f=>f.id===id))}
function fileOwner(key){
 const item=inspection()?.record;
 return item?.files.some(f=>f.id===key)?item:messageForFile(key)||record;
}
const quoteBtn=(key,file=false)=>`<button data-cmd="${file?'quoteFile':'quote'}" data-id="${esc(key)}" class="quote-action" aria-label="${file?'引用文件':'引用消息或所选文字'}">${icon('back',14)}引用</button>`;

function mediaMarkup(e){
 const pics=e.files.filter(f=>f.image);
 return (pics.length?`<div class="posters media count${Math.min(pics.length,4)}">${pics.map(f=>`<div class="art"><button class="picture" data-cmd="view" data-id="${f.id}" aria-label="放大${esc(f.name)}">${thumb(f)}</button><div class="file-name"><span class="ellipsis">${esc(f.name)}</span>${quoteBtn(f.id,true)}</div></div>`).join('')}</div>`:'')+
 (pics.length>1?btn('pairPhotos','对比查看','secondary grant-inline',pics[0].id):'')+
 e.files.filter(f=>!f.image).map(f=>`<div class="record-file"><button class="file" data-cmd="preview" data-id="${f.id}"><i class="f-icon">${icon('paper',18)}</i><span><b class="ellipsis">${esc(f.name)}</b><small>${Math.ceil(f.size/1024)} KB</small></span><em>查看</em></button>${quoteBtn(f.id,true)}</div>`).join('')+
 missingLabel(e.missing);
}

function entryMarkup(e){
 if(e.type==='notice')return `<button class="item-note" data-cmd="related" data-id="${e.item}">${icon('paper',15)}<span class="ellipsis">事项 #${e.number} · ${esc(e.title)}</span><b>${esc(e.status)}</b>${icon('right',14)}</button>`;
 const media=mediaMarkup(e),cut=e.short?'<small class="hint">这条记录超过接口或页面的单条长度上限，仅显示部分内容。</small>':'';
 const text=`<div class="message-body" data-msg="${e.key}">${rich(e.text)}</div>`;
 const q=!chat()?.closed&&!bot()?.paused&&e.text?quoteBtn(e.key):'';
 if(e.type==='report'){
  return `<details data-stable="${e.key}" class="report ${e.status==='未完成'?'warn':''}"><summary><span class="report-mark">${icon(e.status==='已完成'?'check':'paper',16)}</span><span class="report-label"><small>${esc(e.source)} · ${esc(e.status)}　${when(e.when)}</small><b>${esc(e.title)}</b></span>${icon('down',16)}</summary><div class="report-text">${text}${media}${cut}${q}</div></details>`;
 }
 if(e.me)return `<article class="mine"><div class="bubble">${text}${cut}${media}</div>${q}</article>`;
 return assistant(text+cut+media+q,e.when,'chat-message');
}
function chooseQuote(key,isFile=false){
 if(screen!=='chat'||!chat()||chat().closed||bot()?.paused)return;
 const x=isFile?fileOwner(key):thread.entries.find(m=>m.key===key);
 if(!x)return;
 const file=isFile?x.files.find(f=>f.id===key):null;
 if(isFile&&!file)return notify('附件已更新，请刷新后重试。');
 if(file&&draft().files.length>=4)return notify('含引用最多可发送 4 个附件。');
 const picked=!isFile&&selection?.key===key?selection.text:'';
 const snippet=picked||x.text||x.title||'';
 draft().quote={key:x===record?record.stamp:x.key,item:x===record?record.key:'',file:file?.id||'',text:picked.slice(0,1800),title:x.me?'本人':x.source||bot().name,caption:file?file.name:snippet.slice(0,160)};
 draft().nonce=null;selection=null;closeModal();chips();$('input')?.focus();
}
function renderQuote(){
 const q=draft().quote;
 if(!q)return '';
 const picture=objects.get(q.file)?.url;
 return `<div class="quote-strip">${picture?`<img src="${picture}" alt="">`:''}<div><b>回复 ${esc(q.title)}</b><p class="ellipsis">${esc(q.caption)}</p></div>${ic('unquote','close','取消引用','',16)}</div>`;
}

// 只缓存缩略图。读取原图、预览、下载、发送引用都会回到服务端重新核对。
const pendingPhotos=new Set();
let photoBusy=false;
const photoObserver=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){pendingPhotos.add(e.target.dataset.photo);photoObserver.unobserve(e.target)}
 pumpPhotos();
},{rootMargin:'480px 0px'});
function release(key){
 const old=objects.get(key);if(old?.url)URL.revokeObjectURL(old.url);objects.delete(key);
}
function hydrate(){
 const assets=new Set([...(inspection()?.record?.files||[]),...(record?.files||[]),...(thread?.entries||[]).flatMap(e=>e.files||[])].map(f=>f.id));
 for(const key of objects.keys())if(!assets.has(key))release(key);
 photoObserver.disconnect();
 for(const node of document.querySelectorAll('[data-photo]')){
  const key=node.dataset.photo;
  if(objects.has(key)){attachThumb(node,objects.get(key));continue}
  if(node.closest('#modal'))pendingPhotos.add(key);else photoObserver.observe(node);
 }
 pumpPhotos();
}
function attachThumb(node,img){
 if(node.querySelector('img')?.getAttribute('src')===img.url&&img.url)return;
 if(img.url){const el=new Image();el.decoding='async';el.alt=img.name;el.src=img.url;node.replaceChildren(el)}
 else node.innerHTML=`<span class="loading">${icon('gallery',19)}<small>未能载入，点此重试</small></span>`;
}
async function mini(data){
 const url=URL.createObjectURL(data.blob),el=new Image();
 try{
  el.src=url;await el.decode();
  const w=el.naturalWidth,h=el.naturalHeight;
  if(!w||!h||w*h>48000000)throw Error();
  const factor=Math.min(1,540/Math.max(w,h));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(w*factor));canvas.height=Math.max(1,Math.round(h*factor));
  canvas.getContext('2d').drawImage(el,0,0,canvas.width,canvas.height);
  const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
  if(!blob)throw Error();return blob;
 }finally{URL.revokeObjectURL(url)}
}
async function pumpPhotos(){
 if(photoBusy||!session)return;
 photoBusy=true;
 try{
  while(pendingPhotos.size&&session){
   const key=pendingPhotos.values().next().value;pendingPhotos.delete(key);
   const file=fileOwner(key)?.files.find(f=>f.id===key);
   if(!file||!file.image||objects.has(key))continue;
   const rev=revision;
   let blob;
   try{blob=await mini(await getFile(key))}catch(e){if(session&&rev===revision&&['access','denied','stale'].includes(e.code)){invalidate(e);return}}
   if(!session||rev!==revision||!fileOwner(key)?.files.some(f=>f.id===key))continue;
   const img={name:file.name,url:blob?URL.createObjectURL(blob):''};objects.set(key,img);
   for(const node of document.querySelectorAll('[data-photo="'+key+'"]'))attachThumb(node,img);
   if(objects.size>90){
    const first=[...objects.keys()].find(k=>!document.querySelector('#modal [data-photo="'+k+'"]')&&[...document.querySelectorAll('[data-photo="'+k+'"]')].every(el=>{const r=el.getBoundingClientRect();return r.bottom<0||r.top>innerHeight}));
    if(first){
     release(first);
     for(const n of document.querySelectorAll('[data-photo="'+first+'"]')){n.replaceChildren();photoObserver.observe(n)}
    }
   }
  }
 }finally{photoBusy=false}
}

function paint(scroll=false){
 if(!session)return;
 const feed=$('feed'),c=chat();
 // 其他会话的事项更新不重建当前聊天，也不触发图片再次布局。
 const scope=screen==='tasks'?[bots,listReady]:[c,bot()?.name,bot()?.icon,bot()?.items.filter(i=>i.chat===chatId),savedBots];
 const key=JSON.stringify([screen,tab,botId,chatId,itemId,thread,record,scope]);
 if(!scroll&&key===drawn)return;
 const atEnd=feed.scrollHeight-feed.clientHeight-feed.scrollTop<70;
 const expanded=[...feed.querySelectorAll('.report[open]')].map(e=>e.dataset.stable);
 const before=feed.scrollTop,opened=feed.querySelector('.explain')?.open;
 drawn=key;
 if(screen==='tasks'){
  // 列表中段有其他事项移出或更换排序时，仍对齐原先正在看的行。
  const top=feed.getBoundingClientRect().top;
  const anchors=[];
  if(!scroll&&before>2){
   for(const node of feed.querySelectorAll('.taskrow')){
    const rect=node.getBoundingClientRect();
    if(rect.bottom>top+1)anchors.push([node.dataset.id,rect.top-top]);
    if(anchors.length===3)break;
   }
  }
  const focus=feed.contains(document.activeElement)?navKey(document.activeElement):'';
  feed.innerHTML=requests();
  feed.scrollTop=scroll?0:before;
  for(const [key,y]of anchors){
   const el=feed.querySelector('.taskrow[data-id="'+CSS.escape(key)+'"]');
   if(el?.offsetHeight){feed.scrollTop+=el.getBoundingClientRect().top-top-y;break}
  }
  if(focus&&!modal)[...feed.querySelectorAll('button')].find(n=>navKey(n)===focus&&n.offsetHeight)?.focus({preventScroll:true});
  return;
 }
 else if(!bot())feed.innerHTML=empty(savedBots?'暂未选择助手':'选择在此网页中使用的助手','manage','管理助手');
 else if(screen==='new')feed.innerHTML='<div class="new-stage"><div class="brand">'+mark+'</div><h2>想聊些什么？</h2></div>';
 else if(!c)feed.innerHTML=empty('这位助手还没有对话','new','新对话');
 else if(!thread)feed.innerHTML=empty('正在读取原会话…');
 else{
  const messages=thread.entries.map(entryMarkup).join('');
  feed.innerHTML=`<section class="thread">
   <div class="limits">${thread.structured?'最近最多 200 条事件':'最近最多 100 条记录'}${thread.limited?'，已达到本次读取上限':''}。${c.closed?'此对话已关闭，只读。':''}</div>
   ${messages||(!record?empty(thread.unavailable?'当前 Orca 接口未提供该段历史':'还没有可显示的消息'): '')}
   ${sendState()}${thread.requiresMac?`<div class="macbox">${icon('lock',19)}<b>Orca 有原生操作请求。网页没有系统批准权限，请在 Orca 中核对。</b></div>`:''}
   ${taskBar()}${itemBlock()}
  </section>`;
  for(const el of feed.querySelectorAll('.report'))if(expanded.includes(el.dataset.stable))el.open=true;
  if(opened&&feed.querySelector('.explain'))feed.querySelector('.explain').open=true;
 }
 feed.scrollTop=scroll||atEnd?feed.scrollHeight:before;
}
function recipient(){
 const b=bot();
 return `<div class="recipient"><label>${avatar(b)}<strong>${esc(b.name)}</strong>${icon('down',15)}
 <select id="recipient" aria-label="选择新对话的助手" ${post?'disabled':''}>${bots.map(v=>`<option value="${v.key}" ${v===b?'selected':''} ${v.paused?'disabled':''}>${esc(v.name)}${v.paused?'（暂停）':''}</option>`).join('')}</select></label></div>`;
}
function compose(){
 const d=$('dock'),b=bot(),c=chat(),fresh=screen==='new';
 d.hidden=!b||!fresh&&(screen!=='chat'||!c);
 if(d.hidden){d.innerHTML='';return}
 if(c?.closed||b.paused){d.innerHTML=`${fresh?recipient():''}<p class="limits">${c?.closed?'此对话已关闭，可查看记录或新建对话。':'助手已暂停，当前接口不支持恢复助手。'}</p>`;return}
 const m=draft();
 d.innerHTML=(fresh?recipient():'')+`<div class="composer"><div id="attachments"></div>
 <textarea aria-label="给${esc(b.name)}发消息" rows="1" placeholder="给${esc(b.name)}发消息…" id="input" maxlength="18000">${esc(m.text)}</textarea>
 <div class="tools"><input id="filepick" hidden type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.csv,.md,.json">
 <button class="paperclip" data-cmd="files" title="添加文件，也可以粘贴或拖放" aria-label="添加附件">${icon('attach',19)}附件</button>
 <button id="send" class="ic" data-cmd="send" aria-label="发送" title="发送">${icon('up',21)}</button></div></div>`;
 chips();fitInput();
}
function fitInput(){const t=$('input');if(!t)return;t.style.height='0px';t.style.height=t.scrollHeight+'px'}
function dropDraft(m){
 if(m)for(const f of m.files){const src=previews.get(f);if(src)URL.revokeObjectURL(src);previews.delete(f)}
}
function chips(){
 if(!$('attachments'))return;
 const files=draft().files;
 $('attachments').innerHTML=renderQuote()+files.map((f,i)=>{
  let url=previews.get(f);
  if(!url&&/\.(png|jpe?g|webp|gif)$/i.test(f.name)){url=URL.createObjectURL(f);previews.set(f,url)}
  return `<span class="chip">${url?`<img alt="" src="${url}">`:icon('paper',19)}<span class="ellipsis">${esc(f.name)}</span><button aria-label="移除${esc(f.name)}" class="ic" data-cmd="remove" data-id="${i}">${icon('close',15)}</button></span>`;
 }).join('')+(files.length?'<small class="upload-note">以本机文件引用发送</small>':'');
 updateSend();
}
function updateSend(){
 if(!$('send'))return;
 const m=draft();
 $('send').disabled=post||!online||!!m.loading||(!m.text.trim()&&!m.files.length&&!m.quote);
 $('input').readOnly=post;
 if($('recipient'))$('recipient').disabled=post;
 document.querySelector('[data-cmd=files]').disabled=post;
}
async function fingerprint(file){
 if(!hashes.has(file))hashes.set(file,file.arrayBuffer().then(arr=>crypto.subtle.digest('SHA-256',arr)).then(sum=>Array.from(new Uint8Array(sum)).join('.')));
 return hashes.get(file);
}
async function addFiles(list){
 if(!list.length||post||!$('input'))return;
 const m=draft(),key=draftKey();m.loading=(m.loading||0)+1;updateSend();
 const work=async()=>{
  for(const f of list){
   if(!f.size||!/\.(?:png|jpe?g|webp|gif|txt|md|json|csv|pdf)$/i.test(f.name)){notify('此文件无法读取或类型不支持，请从附件按钮重新选择。');continue}
   const quoted=m.quote?.file?fileOwner(m.quote.file)?.files.find(x=>x.id===m.quote.file)?.size||0:0;
   if(f.size>8388608||!/\.(png|jpe?g|webp|gif|pdf)$/i.test(f.name)&&f.size>2097152){notify('每次附件最多 8 MB，文字单件最多 2 MB。');continue}
   const hash=await fingerprint(f);
   if(drafts.get(key)!==m||!session)return;
   if((await Promise.all(m.files.map(fingerprint))).includes(hash)){notify('相同文件已添加。');continue}
   if(m.files.length+Number(!!m.quote?.file)>=4||m.files.reduce((n,x)=>n+x.size,f.size+quoted)>8388608){notify('含引用在内最多 4 个附件，合计 8 MB。');continue}
   m.files.push(f);m.nonce=null;
  }
 };
 const done=(m.adding||Promise.resolve()).then(work);m.adding=done.catch(()=>{});
 try{await done}catch{notify('文件不可读取，请重新选择或拖入。')}
 finally{m.loading--;if(session&&key===draftKey())chips()}
}
function transferFiles(d){
 const files=Array.from(d.files||[]);
 if(!files.length)for(const a of d.items||[])if(a.kind==='file'){const f=a.getAsFile();if(f)files.push(f)}
 return files;
}
function acceptedText(t){
 if(/^(\s*(?:file:\/\/|\/(?:Users|Volumes|private|tmp|home)\/|[a-z]:\\))/i.test(t))return false;
 return true;
}
function insertText(x,t){const a=x.selectionStart,b=x.selectionEnd;x.setRangeText(t.slice(0,18000-x.value.length+b-a),a,b,'end');x.dispatchEvent(new Event('input',{bubbles:true}))}
document.addEventListener('paste',e=>{
 if(!session||post||modal||e.target.id!=='input'||!e.clipboardData)return;
 const d=e.clipboardData,files=transferFiles(d),text=d.getData('text/plain');
 const hinted=Array.from(d.types||[]).some(v=>/files|file-url|nsfilenames|file-list|image\//i.test(v))||[...d.items||[]].some(a=>a.kind==='file')||/^file:\/\//i.test(text)||!!d.getData('text/uri-list').match(/^file:/im);
 if(!files.length&&!hinted)return;
 e.preventDefault();
 if(!files.length)return notify('浏览器未提供文件内容，请用附件按钮选择或拖入。');
 if(text&&acceptedText(text)&&!files.some(x=>x.name===text.trim()))insertText(e.target,text);
 addFiles(files);
});
document.addEventListener('dragover',e=>{
 if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
 e.preventDefault();if(session&&!post&&$('input')&&!modal)$('dock').classList.add('dragging');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('dock').classList.remove('dragging')});
document.addEventListener('drop',e=>{
 $('dock').classList.remove('dragging');
 if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
 e.preventDefault();
 if(!session||post||!$('input')||modal)return;
 const files=transferFiles(e.dataTransfer);
 if(files.length){$('input').focus();addFiles(files)}else notify('请从附件按钮选择文件。');
});


function shell(){
 if(!session)return;
 rail();topbar();compose();paint(true);
}

const parents=[];
function keepParent(){
 const d=$('modal');
 if(!d.open||!['decision','details','preview'].includes(modal?.type))return;
 const body=d.querySelector('.inside');
 parents.push({modal,cls:d.className,scroll:body?.scrollTop||0,active:document.activeElement,nodes:[...d.childNodes]});
}
function clearLarge(){
 if(modal?.type==='gallery')for(const p of modal.pics)if(p.url){URL.revokeObjectURL(p.url);p.url=''}
}
function closeModal(back=false){
 const d=$('modal');clearLarge();
 if(back&&parents.length){
  const prev=parents.pop();modal=prev.modal;d.className=prev.cls;d.replaceChildren(...prev.nodes);
  const body=d.querySelector('.inside');if(body)body.scrollTop=prev.scroll;
  hydrate();(prev.active?.isConnected?prev.active:d.querySelector('.modal-head button'))?.focus({preventScroll:true});return;
 }
 parents.length=0;
 if(d.open)d.close();d.replaceChildren();modal=null;
 if(session)hydrate();
}
function openModal(type,title,body,foot=''){
 const d=$('modal');
 if(type!==modal?.type&&['preview','url','decision','review'].includes(type))keepParent();
 clearLarge();modal={type};d.className='modal-'+type;
 d.innerHTML=`<div class="modal-head"><h2 class="ellipsis" id="modalTitle">${esc(title)}</h2>${ic('close','close','关闭','',21)}</div><div class="inside" tabindex="0">${body}</div>${foot?`<div class="modal-foot">${foot}</div>`:''}`;
 if(!d.open)d.showModal();else d.querySelector('.modal-head button')?.focus({preventScroll:true});
}

async function manage(){
 pop='';rail();
 const old=gen,d=await api('catalog');
 if(old!==gen)return;
 const list=d.bots.map(b=>`<label>${avatar(b)}<span>${esc(b.name)}</span><input type="checkbox" name="enabled" value="${b.key}" ${b.allowed?'checked':''}></label>`).join('');
 openModal('manage','管理助手',`<p class="sub">选择可在网页访问的助手（最多 32 个）。本机记住你的选择，下次本人登录后自动恢复。</p>
 ${d.notice?`<p class="draft-reason">${esc(d.notice)}</p>`:''}
 <div class="botlist">${list||'未找到可用的本机助手。'}</div>
 <small class="hint">取消勾选并保存后，对应的对话、附件和待办将不再可见。新助手需单独勾选。</small>`,
 btn('unselect','清空选择','text-action')+btn('close','取消')+btn('apply','保存设置','primary'));
}
async function save(){
 if(modal?.type!=='manage'||modal.saving)return;
 const form=modal;form.saving=true;
 const keys=Array.from($('modal').querySelectorAll('input:checked'),el=>el.value);
 for(const el of $('modal').querySelectorAll('input,button'))el.disabled=true;
 const old=++revision;
 // 隐藏动作一开始即卸载所有旧内容，即使刷新失败也不保留旧页面。
 clearFiles();bots=[];railHTML='';listReady='loading';savedScroll=0;thread=record=null;drawn='';$('feed').replaceChildren();$('rail').replaceChildren();$('dock').replaceChildren();$('bar').replaceChildren();
 let s;
 try{s=await api('grantBots',{keys,save:true})}
 catch(e){if(session){form.saving=false;for(const el of $('modal').querySelectorAll('input,button'))el.disabled=false;drawer=false;pop='';online=false;shell();last=0;
  if(e.code==='preferences'){decisions.clear();for(const d of drafts.values())dropDraft(d);drafts.clear()}
  if(e.code!=='preferences')closeModal();
 }throw e}
 if(old!==revision||!session)return;
 closeModal();clearFiles();decisions.clear();foldedTasks.clear();
 const remain=new Set(s.bots.flatMap(b=>['new-'+b.key,...b.chats.map(c=>c.key)]));
 for(const k of drafts.keys())if(!remain.has(k)){dropDraft(drafts.get(k));drafts.delete(k)}else if(drafts.get(k).quote?.file)drafts.get(k).quote=null;
 drawer=false;record=thread=null;drawn='';adopt(s);shell();await sync(false,true);if(session&&online)notify('已保存，下次本人登录自动恢复。');
}
function filesAsData(files){
 return Promise.all(files.map(f=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(Error());
  reader.onload=()=>resolve({name:f.name,bytes:String(reader.result).split(',')[1]});
  reader.readAsDataURL(f);
 })));
}
function startDraft(chosen=bot()){
 if(post)return;
 if(!bots.length)return manage();
 const b=chosen&&!chosen.paused?chosen:bots.find(x=>!x.paused)||bots[0];
 revision++;drawer=false;pop='';screen='new';thread=record=null;drawn='';closeModal();clearFiles();
 botId=b.key;chatId=itemId='';remember();shell();$('input')?.focus({preventScroll:true});
}
async function send(){
 if(post||!online||!$('input')||$('send').disabled)return;
 const m=draft(),at=revision,initial=draftKey(),fresh=screen==='new';
 let data=context(),creating=false;
 post=true;updateSend();
 try{
  const files=await filesAsData(m.files);
  if(at!==revision||!session)return;
  if(fresh){
   creating=true;
   m.createId=m.createId||id();
   const req=await api('new',{...data,id:m.createId});
   const snap=await api('snapshot');
   if(at!==revision||!session)return;
   const b=snap.bots.find(x=>x.key===data.bot);
   if(!b?.chats.some(c=>c.key===req.key&&!c.home&&!c.closed)||snap.epoch!==data.epoch)throw Error();
   bots=snap.bots;epoch=snap.epoch;savedBots=!!snap.saved;selectionNotice=snap.notice||'';screen='chat';select(b,req.key);expandedBots.set(b.key,true);
   drafts.delete(initial);drafts.set(chatId,m);delete m.createId;
   data=context();creating=false;shell();revealHistory();
  }
  if(at!==revision||!session)return;
  m.nonce=m.nonce||id();
  const quote=m.quote?{key:m.quote.key,file:m.quote.file,item:m.quote.item,text:m.quote.text}:null;
  const out=await api('send',{...data,text:m.text,id:m.nonce,files,quote});
  if(out.status==='refused'){m.nonce=null;notify('未被接收，请检查内容再发。')}
  else{
   if(drafts.get(data.chat)===m){dropDraft(m);drafts.delete(data.chat)}
   if(out.status==='unknown')notify('收件状态待核对，请勿重复发送。');
  }
  if(at===revision&&screen==='chat')compose();
 }catch(e){
  if(!session)return;
  if(creating&&at===revision){
   openModal('native','未核实新对话','<p>草稿仍保留，未向主对话发送。请刷新聊天列表，核对是否已创建独立会话。</p>',btn('close','知道了','primary'));
  }else{
   if(e.seen&&['input','native','rejected','quote'].includes(e.code))m.nonce=null;
   notify(e.seen?e.message:'连接中断，请核对收件状态。相同草稿重试不会重新投递。');
  }
 }finally{post=false;updateSend();sync(false,true)}
}



async function getFile(key){
 const source=fileOwner(key),file=source?.files.find(f=>f.id===key);
 if(!file)throw Object.assign(Error('附件已经更新，请重新打开。'),{seen:true});
 const scope=inspection(),side=scope?.record===source,rev=revision,item=side||source===record;
 const raw=await api(item?'file':'chatFile',{...(side?scope.ctx:context()),message:source.key,stamp:source.stamp,file:key});
 if(rev!==revision||!session||item&&(side?inspection()?.record:record)?.stamp!==source.stamp||!fileOwner(key)?.files.some(f=>f.id===key)||raw.size!==file.size)throw Error();
 return {...file,blob:raw.slice(0,raw.size,file.mime)};
}
async function download(key){
 const here=modal,file=await getFile(key);
 if(here!==modal||!session)return;
 const a=document.createElement('a');a.href=URL.createObjectURL(file.blob);
 a.download=file.name+(/\.(?:html?|js|ts|css|py)$/i.test(file.name)?'.txt':'');
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

// 在惰性 template 中解析，逐节点构造静态副本。无原始属性、样式、事件、地址、表单或脚本。
function inertPage(text){
 const tags=new Set('article main section div span strong p h1 h2 h3 h4 h5 h6 b em small i br hr table thead tbody tfoot th td tr ul ol li code pre header footer blockquote figure figcaption'.split(' '));
 const template=document.createElement('template'),result=document.createElement('main');
 template.innerHTML=text;
 let budget=5000;
 function copy(node,parent,depth){
  if(--budget<0||depth>30)return;
  if(node.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(node.data));return}
  if(node.nodeType!==Node.ELEMENT_NODE||node.namespaceURI!==document.documentElement.namespaceURI)return;
  const tag=node.localName;
  if(['script','style','iframe','object','embed','video','link','noscript','meta','template','base','form','title'].includes(tag))return;
  if(tag==='img'){parent.append(document.createTextNode(node.alt||'[图片]'));return}
  const next=tags.has(tag)?document.createElement(tag):parent;
  if(next!==parent)parent.append(next);
  for(const n of node.childNodes){if(budget<0)break;copy(n,next,depth+1)}
 }
 for(const node of template.content.childNodes)copy(node,result,0);
 return '<!doctype html><html lang="zh-CN"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;;style-src &#39;unsafe-inline&#39;;base-uri &#39;none&#39;;form-action &#39;none&#39;"><style>body{color:#193146;background:#f4f8fc;font:16px/1.75 system-ui;margin:0;overflow-wrap:anywhere}main{padding:18px}article,section{padding:10px;background:white;border-radius:12px;margin:10px 0}h1,h2{color:#1c598d;line-height:1.35}table{border-collapse:collapse}th,td{border:1px solid #cdddff;padding:6px}pre{white-space:pre-wrap}</style>'+result.outerHTML+'</html>';
}
async function preview(key){
 const parent=modal,file=await getFile(key);
 if(parent!==modal||!session)return;
 if(file.image)return gallery(key);
 const text=file.mime.startsWith('text/')?await file.blob.text():'';
 let html='';
 if(file.mime==='text/html')html='<p class="sub">静态内容预览，已隔离脚本、链接和外部资源。</p><iframe sandbox="" referrerpolicy="no-referrer" title="网页内容预览"></iframe>';
 else if(file.mime==='application/pdf')html='<p>PDF 已核对来源。此页不运行嵌入式 PDF 内容，请下载后在设备上打开。</p>';
 else if(file.mime==='text/csv')html='<div class="tablebox"><table>'+text.split(/\r?\n/).slice(0,100).map(row=>'<tr>'+row.split(',').slice(0,20).map(cell=>'<td>'+esc(cell)+'</td>').join('')+'</tr>').join('')+'</table></div><small>简略预览前 100 行，按逗号分列。</small>';
 else if(file.mime==='text/markdown')html=rich(text.slice(0,50000));
 else html=`<pre class="note">${esc(text.slice(0,50000))}</pre>`;
 if(text.length>50000&&file.mime!=='text/html')html+='<small>长文仅预览前 50000 字。</small>';
 if(parent!==modal||!session)return;
 openModal('preview',file.name,html,(!inspection()&&!chat()?.closed?btn('quoteFile','引用','secondary',file.id):'')+btn('close','关闭')+btn('download','下载文件','primary',file.id));
 modal.file=key;modal.stamp=fileOwner(key)===record?record.stamp:null;
 if(file.mime==='text/html')$('modal').querySelector('iframe').srcdoc=inertPage(text);
}

async function gallery(key,pair=false){
 const owner=fileOwner(key),pics=(owner?.files||[]).filter(f=>f.image).map(f=>({...f})),index=pics.findIndex(f=>f.id===key);
 if(index<0||pair&&pics.length<2)return;
 const here=modal,at=revision;
 const g={type:'gallery',task:owner===record,pics,i:pair?1:index,pin:pair?0:null,zoom:false,stamp:owner===record?record.stamp:null};
 const initial=await originals(g,g.i,g.pin);
 if(here!==modal||at!==revision||!session)return;
 keepParent();modal=g;installOriginals(g,initial);
 if(objects.has(key)&&!objects.get(key).url){release(key);pendingPhotos.add(key);pumpPhotos()}
}
async function originals(g,i,pin){
 const all=[];
 for(const k of pin===null?[i]:[pin,i]){
  const f=await getFile(g.pics[k].id);
  const u=URL.createObjectURL(f.blob);
  try{const img=new Image();img.src=u;await img.decode();if(!img.naturalWidth)throw Error();all.push({k,blob:f.blob,w:img.naturalWidth})}
  catch{throw Object.assign(Error('此图片无法解码，请让助手重新提供。'),{seen:true})}
  finally{URL.revokeObjectURL(u)}
 }
 return all;
}
function installOriginals(g,blobs){
 clearLarge();
 for(const {k,blob,w}of blobs){g.pics[k].url=URL.createObjectURL(blob);g.pics[k].width=w}
 showGallery();
}
async function switchPic(i,pin,zoom=false){
 const g=modal;
 if(!g||g.type!=='gallery'||g.loading||!g.pics[i])return;
 g.loading=true;
 try{
  const data=await originals(g,i,pin);
  if(modal!==g||!session)return;
  g.i=i;g.pin=pin;g.zoom=zoom;installOriginals(g,data);
 }catch(e){if(modal===g){if(['access','denied','stale'].includes(e.code))invalidate(e);else{closeModal(true);notify(e.seen?e.message:'图片未能读取，请刷新。')}}}
 finally{g.loading=false}
}
function step(k){
 if(modal?.type!=='gallery')return;
 const n=modal.pics.length;
 if(n<2)return;
 let i=(modal.i+k+n)%n;
 if(i===modal.pin&&n>2)i=(i+k+n)%n;
 return changePic(i);
}
function changePic(i){return switchPic(i,i===modal.pin?modal.i:modal.pin)}

function showGallery(){
 const d=$('modal'),{i,pin,zoom,pics}=modal,split=pin!=null,n=pics.length,canPick=modal.task&&record?.pending&&!record.delivery&&record.q&&!parents.length;
 const panel=k=>`<figure class="exhibit ${k===i?'live':''}"><button class="artwork" data-cmd="${split?'single':'zoom'}" data-id="${k}" aria-label="查看${esc(pics[k].name)}"><img draggable="false" src="${pics[k].url}" alt="${esc(pics[k].name)}"></button>${split?`<figcaption class="ellipsis">${esc(pics[k].name)}</figcaption>`:''}</figure>`;
 d.className='modal-view';
 d.innerHTML=`<div class="gallery ${split?'paired':''} ${zoom?'zoomed':''}">
 <div class="view-top"><h2 class="ellipsis" id="modalTitle">${split?'双图对比':esc(pics[i].name)}</h2>
 ${n>1?btn('compare',icon('compare',17)+(split?'单图查看':'双图对比'),''):''}
 ${split?'':ic('zoom',zoom?'minus':'zoom',zoom?'缩小':'放大','',21)}${ic('close','close','关闭大图','',22)}</div>
 <div class="stage">${n>1?ic('prev','left','上一张','prev',24):''}<div class="artboard" id="artboard">${split?panel(pin):''}${panel(i)}</div>${n>1?ic('next','right','下一张','next',24):''}</div>
 <div class="view-bottom"><div class="thumbs">${pics.map((f,k)=>`<button data-cmd="thumb" data-id="${k}" aria-label="${esc(f.name)}" aria-pressed="${k===i}" class="${k===pin?'fixed':''}">${objects.get(f.id)?.url?`<img src="${objects.get(f.id).url}" alt="">`:''}${k+1}</button>`).join('')}</div>
 ${btn('download','下载',canPick||parents.length?'secondary':'primary',pics[i].id)}
 ${parents.length?btn('close','返回','primary'):canPick?btn('usePic',record.replyReason?'整理答复':'回复问题','primary',pics[i].id):!chat()?.closed?btn('quoteFile','引用','secondary',pics[i].id):''}</div></div>`;
 if(!d.open)d.showModal();else d.querySelector('[data-cmd=close]')?.focus({preventScroll:true});
 if(zoom){const a=$('artboard');a.querySelector('.exhibit').style.width=Math.max(a.clientWidth*1.2,Math.min(pics[i].width,Math.max(a.clientWidth*2,1600)))+'px';a.scrollLeft=(a.scrollWidth-a.clientWidth)/2;a.scrollTop=0}
 d.querySelector('.thumbs [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}

// 只折叠能逐行精确对应到表单的题干和选项，保留其余说明与可展开的原文。
function compactQuestion(q){
 if(q.questions.length===1&&q.text.trim()===q.questions[0].title.trim())return '';
 const lines=q.text.split('\n'),skip=new Set(),norm=s=>s.trim().replace(/^\*\*(.*)\*\*$/,'$1').replace(/\s+/g,' ');
 const title=s=>norm(s.replace(/^\s*(?:#{1,5}\s*|(?:问题\s*)?\d{1,2}[.、)）:：]\s*)/,''));
 for(const d of q.questions){
  const i=lines.findIndex((l,n)=>!skip.has(n)&&title(l)===norm(d.title));
  if(i<0)continue;
  let j=i+1;const covered=[i];
  for(const o of d.options){
   while(j<lines.length&&!lines[j].trim())j++;
   const l=lines[j]?.replace(/^\s*[-*•+]\s*/,'');
   const option=o.label+(o.recommended?' (recommended)':'')+(o.detail?': '+o.detail:'');
   if(!l||![norm(o.label),norm(option)].includes(norm(l)))break;
   covered.push(j++);
  }
  if(covered.length===d.options.length+1)covered.forEach(n=>skip.add(n));
 }
 return lines.filter((_,i)=>!skip.has(i)).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
function decide(){
 const v=record,q=v?.q;
 if(!v?.pending||!q)return;
 const n=q.questions.length,picks=decisions.get(v.stamp)||{answers:q.questions.map(()=>({picks:[],text:''})),note:''};
 const reason=v.delivery?'此题已有投递记录。可以查看或复制草稿，不能重复发到聊天。':v.replyReason;
 const summary=compactQuestion(q);
 const changed=summary!==q.text.trim()&&!(n===1&&q.text.trim()===q.questions[0].title);
 const contextText=summary.length>210&&n?summary.slice(0,190)+'…':summary;
 const context=`<div class="preamble">${contextText?rich(contextText):''}${changed||contextText!==summary?`<details><summary>查看原文</summary><div class="original">${esc(q.text)}</div></details>`:''}</div>`;
 const body=`${reason?`<p class="draft-reason">${esc(reason)}</p>`:''}${context}${fileList(v,true)}
 ${q.questions.map((x,j)=>`<fieldset id="quiz${j}"><legend>${n>1?`<span class="qindex">${j+1}</span>`:''}${esc(x.title)} <small>${x.options.length?(x.multi?'多选':'单选'):'文字回复'}</small></legend>
 ${x.options.map((o,k)=>`<label class="choice"><input type="${x.multi?'checkbox':'radio'}" name="q${j}" value="${k}" ${picks.answers[j].picks.includes(k)?'checked':''}><span>${esc(o.label)}${o.recommended?'<em>建议</em>':''}${o.detail?`<small>${esc(o.detail)}</small>`:''}</span></label>`).join('')}
 <textarea rows="1" data-slot="${j}" class="feedback" maxlength="1500" aria-label="第 ${j+1} 项文字答复" placeholder="${x.options.length?'补充意见，或直接写下答复':'填写答复'}">${esc(picks.answers[j].text)}</textarea></fieldset>`).join('')}
 ${n===1?'':`<label class="input-label" for="opinion">${n?'整体补充（选填）':'你的答复'}</label>
 <textarea rows="${n?1:3}" class="feedback" id="opinion" maxlength="2000" placeholder="写下你的意见">${esc(picks.note)}</textarea>`}`;
 const steps=n>1?`<nav class="steps" aria-label="跳转问题">${q.questions.map((_,j)=>`<button data-cmd="jump" data-id="${j}" aria-label="第 ${j+1} 题">${j+1}</button>`).join('')}<span id="answered" aria-live="polite"></span></nav>`:'';
 const foot=`<span class="purpose">${reason?'仅整理草稿':'预览后由你决定是否发送'}</span>`+btn('prepare',reason?'预览草稿':'预览答复','primary');
 openModal('decision','回复事项 #'+v.number,body,foot);
 modal.stamp=v.stamp;
 if(steps)$('modalTitle').insertAdjacentHTML('afterend',steps);
 $('modal').classList.toggle('short',n<2&&!v.files.length&&summary.length<150);
 for(const t of $('modal').querySelectorAll('.feedback'))growReply(t);
 captureDecision();hydrate();
}
function growReply(t){
 if(!t?.matches('textarea.feedback'))return;
 t.style.height='auto';t.style.height=(t.scrollHeight+2)+'px';
}
function jump(j){
 const field=$('quiz'+j);
 if(!field)return;
 field.querySelector('input:checked,input,textarea')?.focus({preventScroll:true});
 field.scrollIntoView({block:'start',behavior:'instant'});
}
function captureDecision(){
 const answers=record.q.questions.map((x,j)=>({picks:[...$('modal').querySelectorAll('input[name=q'+j+']:checked')].map(i=>Number(i.value)),text:$('modal').querySelector('[data-slot="'+j+'"]').value}));
 const value={answers,note:$('opinion')?.value||''};decisions.set(record.stamp,value);
 if($('answered')){
  let total=0;
  answers.forEach((a,j)=>{
   const done=!!(a.picks.length||a.text.trim());if(done)total++;
   const b=$('modal').querySelector('[data-cmd="jump"][data-id="'+j+'"]');
   b.classList.toggle('ready',done);b.setAttribute('aria-label','第 '+(j+1)+' 题，'+(done?'已答':'未答'));
  });
  const stat=total+'/'+answers.length+' 已答';if($('answered').textContent!==stat)$('answered').textContent=stat;
 }
 return value;
}
async function prepare(){
 const here=modal,body={...context(),...captureDecision(),id:id(),stamp:record.stamp};
 const empty=body.answers.findIndex(a=>!a.picks.length&&!a.text.trim());
 if(empty!==-1){jump(empty);throw Object.assign(Error('第 '+(empty+1)+' 题还未答复，请选择或填写文字。'),{seen:true})}
 const d=await api('prepare',body);
 if(modal!==here)return;
 const saved=decisions.get(body.stamp);
 if(!saved||JSON.stringify(saved)!==JSON.stringify({answers:body.answers,note:body.note})||record.stamp!==body.stamp){
  notify('内容已更新，请重新预览。');return;
 }
 const send=d.canSend,buttons=btn('close','返回修改')+(send?btn('sendReply','发送到原会话','primary','',true):btn('clipboard','复制草稿','primary'));
 const tip=send?'仅发送下方文字。助手会按现有权限处理消息，原事项是否更新需另行核对。':d.reason;
 openModal('review',(send?'预览答复':'答复草稿')+' · #'+d.target.number,
  `${routeView(d.target,send)}<p class="reply-hint">${esc(tip)}</p>
  <div class="wire-heading">${send?'发送正文':'仅供复制'}${send?'<span>普通聊天</span>':''}</div>
  <pre class="reply-wire" id="replyWire"></pre>
  <details class="wire-original"><summary>核对原题（不随聊天发送）</summary><div>${esc(record.q.text)}</div></details>
  <p class="hint">${send?'确认前请核对目标和全文。预览两分钟内有效。':'没有发送或提交。请在 Orca 的「需要你」核对原请求。'}</p>`,buttons);
 $('replyWire').textContent=d.text;
 const m=modal;
 Object.assign(m,{text:d.text,target:d.target,payload:{bot:body.bot,chat:body.chat,item:body.item,epoch:body.epoch,stamp:body.stamp,id:body.id},stamp:body.stamp,confirmation:d.confirmation,until:d.until,delivery:d.delivery});
 if(send){
  // 刚打开预览时不接收上一屏的连击。
  setTimeout(()=>{if(m===modal&&!m.sending)$('modal').querySelector('[data-cmd=sendReply]').disabled=false},500);
 }
}
function routeView(target,send=true){
 return `<section class="reply-path">${avatar(bot())}<div><small>${send?'目标会话':'原事项所属会话'}</small>
 <strong>${esc(target.bot)}<i> / </i>${esc(target.chat)}${target.home&&target.chat!=='主对话'?'（主对话）':''}</strong>
 <span>#${target.number}　${esc(target.title)}</span></div></section>`;
}
const receiptTitle=value=>({accepted:'原会话已收到消息',queued:'原会话已接收，发送时消息已排队',refused:'Orca 已拒收消息',unknown:'未能核实聊天回执'})[value]||'没有聊天发送记录';
function priorInfo(v){
 if(!v.delivery)return '';
 return `<p class="reason">${esc(receiptTitle(v.delivery))}。原题仍在等待答复，请通过「查看详情」核对最新记录。此处不会重复发送。</p>`;
}
function renderCheck(d){
 const m=modal;
 if(!m||m.type!=='delivery')return;
 m.delivery=d.delivery||m.delivery;
 const ok=['queued','accepted'].includes(m.delivery);
 const title=receiptTitle(m.delivery);
 const txt=!m.delivery?'网页没有向聊天提交这份草稿。':ok?'收件回执只说明聊天送达。':m.delivery==='refused'?'请核对原会话的接收条件。此题不会自动重发。':'请先查看原会话，避免重复。此题不会自动重发。';
 const detail=d.unavailable?'暂时取不到最新记录，请稍后回读。':d.verified?'核实到本人对这道原题的匹配答复。':
  d.replaced?'已换成另一道问题，请查看最新内容。':
  d.same?'原题仍在等待本人答复。请勿重复发送。':
  d.done?'事项记录显示已完成，无法据此认定由这条消息触发。':
  d.changed?'原事项已更新，未核实到与本题匹配的本人答复。':'没有核实到原题的处理结果。';
 const html=`<section><i class="${ok?'received':''}">${icon(ok?'done':'paper',20)}</i><div><strong>${esc(title)}</strong><p>${txt}</p></div></section>
  <section><i>${icon(d.done?'check':'clock',20)}</i><div><strong>原事项 · ${esc(d.unavailable?'回读失败':d.stage)}</strong><p>${detail}</p></div></section>`;
 if(m.lastHTML!==html){$('replyResults').innerHTML=html;m.lastHTML=html}
 if(d.changed&&m.lastStage!==d.stage){
  const phase=m.lastStage=d.stage;
  // 仅依据最新列表更新徽标，不根据聊天回执减数。
  Promise.all([api('snapshot'),api('item',context())]).then(([snap,latest])=>{
   if(!session||modal!==m||m.lastStage!==phase)return;
   if(snap.epoch!==epoch||!snap.bots.some(b=>b.key===botId&&b.chats.some(c=>c.key===chatId)))return invalidate({code:'access'});
   if(record?.stamp!==latest.stamp)clearFiles();
   bots=snap.bots;record=latest;rail();topbar();paint(false);
  }).catch(e=>{
   if(session&&modal===m&&m.lastStage===phase){m.lastStage='';if(['access','denied','runtime'].includes(e.code))invalidate(e)}
  });
 }
}
function showCheck(m,d){
 if(!session||modal!==m)return;
 parents.length=0;
 openModal('delivery','核对结果 · #'+m.target.number,
  routeView(m.target,!!(m.delivery||d.delivery))+'<div class="reply-results" id="replyResults" role="status"></div>',
  btn('originHere','回到原会话')+btn('check','回读原事项','primary'));
 Object.assign(modal,{payload:m.payload,target:m.target,delivery:m.delivery});
 renderCheck(d);
}
async function checkReply(manual=false){
 const m=modal;
 if(!m?.payload||m.checking||m.sending)return;
 m.checking=true;
 try{
  const d=await api('checkAnswer',m.payload);
  if(modal!==m||!session)return;
  if(m.type==='delivery'){renderCheck(d);if(manual)notify('已回读原事项。')}
  else showCheck(m,d);
 }catch(e){
  if(modal!==m||!session)return;
  if(['denied','access','runtime'].includes(e.code)){invalidate(e);return}
  if(m.type==='delivery')renderCheck({unavailable:true});
  else if(manual)throw e;
 }finally{m.checking=false}
}
function formNotice(text){
 if(!modal)return notify(text);
 const d=$('modal'),note=document.createElement('p');
 note.className='warning';note.setAttribute('role','alert');note.textContent=text;
 d.querySelector('.warning')?.remove();d.insertBefore(note,d.querySelector('.modal-foot'));
}
async function deliverReply(){
 const m=modal;
 if(m?.type!=='review'||!m.confirmation||m.sending)return;
 const wire=$('replyWire')?.textContent;
 if(wire!==m.text||dateNow()>=m.until){
  closeModal(true);formNotice('预览已过期或文字有变，请重新预览。');return;
 }
 m.sending=true;
 const packet={...m.payload,text:wire,confirmation:m.confirmation,intent:'send-to-original-chat'};
 m.confirmation=null;
 const button=$('modal').querySelector('[data-cmd=sendReply]');
 button.textContent='正在核对并发送…';
 $('modal').querySelectorAll('[data-cmd=close]').forEach(b=>b.disabled=true);
 try{
  human=true;const d=await api('deliverReply',packet,true);
  showCheck(m,d);
 }catch(e){
  if(modal!==m||!session)return;
  if(e.code==='stale'){
   m.sending=false;closeModal(true);
   await guardModal();
   if(modal?.type==='decision')formNotice('目标或事项已变化，未发送。请重新核对并预览。');
   return;
  }
  if(['access','denied','runtime'].includes(e.code)){invalidate(e);return}
  if(['native','preview','book','input','busy','offline'].includes(e.code)){closeModal(true);formNotice(errorText(e));return}
  // 收件不明时只能读，不能把网络超时当作未投递。
  m.delivery='unknown';showCheck(m,{unavailable:true});
  await checkReply();
 }finally{m.sending=false}
}
async function copyDecision(){
 const m=modal,number=record.number;
 let copied=false;
 try{await navigator.clipboard.writeText(m.text);copied=true}catch{}
 if(m!==modal||!session)return;
 if(!copied){
  const range=document.createRange();range.selectNodeContents($('replyWire'));window.getSelection().removeAllRanges();window.getSelection().addRange(range);
 }
 $('modal').querySelector('.hint').textContent=(copied?'草稿已复制':'请手动复制高亮文字')+'，尚未提交。请在 Orca「需要你」核对事项 #'+number+' 并亲自处理。';
 $('modal').querySelector('.modal-foot').innerHTML=btn('close','返回修改')+btn('check','回读原事项','primary');
}
function dismiss(){
 if(modal?.sending||modal?.saving)return;
 const reload=modal?.type==='delivery';
 closeModal(!reload);if(reload)sync(true,false);
}


async function run(cmd,k,target){
 const b=bot(),m=modal;
 if(!session&&cmd!=='login')return;
 switch(cmd){
  case 'login':if(!session)return authorize();break;
  case 'logout':
   try{await api('logout')}finally{lock('此窗口已退出。')}break;
  case 'manage':return manage();
  case 'unselect':if(m?.type==='manage')for(const checkbox of $('modal').querySelectorAll('.botlist input'))checkbox.checked=false;break;
  case 'apply':return save();
  case 'drawer':drawer=true;rail();break;
  case 'drawer-close':drawer=false;pop='';rail();break;
  case 'fold':if(small.matches)drawer=false;else folded=!folded;pop='';rail();break;
  case 'workToggle':workFolded=!workFolded;rail();break;
  case 'workList':inbox('ongoing');break;
  case 'inspect':return inspectWork(target,k);
  case 'group':expandedBots.set(k,target.getAttribute('aria-expanded')!=='true');rail();break;
  case 'history':{
   const source=bots.find(v=>v.key===target.dataset.bot);if(source?.chats.some(c=>c.key===k))navigate(source,k);break;
  }
  case 'new':return startDraft();
  case 'url':return inspectLink(k);
  case 'copyUrl':return copyAddress(k);
  case 'quote':return chooseQuote(k);
  case 'quoteFile':return chooseQuote(k,true);
  case 'unquote':draft().quote=null;draft().nonce=null;chips();break;
  case 'pairPhotos':return gallery(k,true);
  case 'back':if(screen==='tasks'&&tasksFromNew&&b)return startDraft(b);navigate(b,chatId,itemId);break;
  case 'tasks':inbox();break;
  case 'collapseTasks':return collapseTasks(target,k);
  case 'tab':tab=k;rail();topbar();paint(true);break;
  case 'origin':navigate(bots.find(x=>x.key===target.dataset.bot),target.dataset.chat,k);break;
  case 'related':navigate(b,chatId,k);break;
  case 'retry':return sync(true,false);
  case 'files':$('filepick').click();break;
  case 'remove':if(!post){const files=draft().files.splice(+k,1);dropDraft({files});draft().nonce=null;chips()}break;
  case 'send':return send();
  case 'redo':openModal('redo','重新发送这条消息？','<p>上一轮未成功完成，可能已执行部分操作。请先在原会话核对，确认后将发起新一轮。</p>',btn('close','取消')+btn('sendAgain','重新发送','primary',k));break;
  case 'sendAgain':await api('redo',{...context(),previous:k,id:id()});closeModal();return sync(false,true);
  case 'replay':await api('replay',{...context(),id:k});return sync(false,true);
  case 'details':return details();
  case 'originHere':if(inspection())return returnToTask(inspection());closeModal();$('decision')?.scrollIntoView({block:'nearest'});return sync(true,false);
  case 'jump':return jump(+k);
  case 'preview':return preview(k);
  case 'download':return download(k);
  case 'view':return gallery(k);
  case 'pair':return gallery(record.files.find(f=>f.image).id,true);
  case 'prev':step(-1);break;
  case 'next':step(1);break;
  case 'thumb':changePic(+k);break;
  case 'single':return switchPic(+k,null);
  case 'zoom':return switchPic(m.i,m.pin,!m.zoom);
  case 'compare':return m.pin===null?switchPic((m.i+1)%m.pics.length,m.i):switchPic(m.i,null);
  case 'selectPicture':selectPicture(k);break;
  case 'usePic':selectPicture(k,true);break;
  case 'decide':decide();break;
  case 'prepare':return prepare();
  case 'clipboard':return copyDecision();
  case 'sendReply':return deliverReply();
  case 'check':return checkReply(true);
  case 'close':dismiss();break;
 }
}
const oneAtTime=new Set();
document.addEventListener('click',async e=>{
 $('toast').hidden=true;const button=e.target.closest('[data-cmd]');

 if(!button||button.disabled||modal?.saving||post&&['new','group','history','tasks','inspect','workList','origin','related','apply','quote','quoteFile','unquote','manage'].includes(button.dataset.cmd))return;
 const {cmd,id:k}=button.dataset;
 if(oneAtTime.has(cmd)||cmd==='sendReply'&&(!e.isTrusted||e.detail>1))return;
 const slow=['details','inspect','retry','pairPhotos','new','verify','prepare','check','sendReply','apply','sendAgain','replay','login','download','preview','view','pair'].includes(cmd);
 $('modal').querySelector('.warning')?.remove();
 if(slow){oneAtTime.add(cmd);button.disabled=true;button.setAttribute('aria-busy','true')}
 try{await run(cmd,k,button)}
 catch(err){
  const msg=errorText(err);
  if(modal){
   const node=document.createElement('p');node.className='warning';node.textContent=msg;
   $('modal').insertBefore(node,$('modal').querySelector('.modal-foot'));
   if(['sendReply','check','prepare'].includes(cmd)&&['stale','native','duplicate'].includes(err.code)){$('modal').querySelector('.modal-foot').innerHTML=btn('close','关闭并重新查看')}
  }else notify(msg);
  if(['stale','access','denied'].includes(err.code))invalidate(err);
 }finally{if(slow){oneAtTime.delete(cmd);button.disabled=false;button.removeAttribute('aria-busy')}}
});
document.addEventListener('input',e=>{
 if(e.target.id==='input'){
  draft().text=e.target.value;draft().nonce=null;fitInput();updateSend();
 }else if(modal?.type==='decision'){growReply(e.target);if(!e.isComposing)revealInput();captureDecision()}
});
document.addEventListener('change',e=>{
 if(e.target.id==='recipient'&&screen==='new'&&!post){
  const picked=bots.find(x=>x.key===e.target.value&&!x.paused);if(picked)startDraft(picked);
 }else if(e.target.id==='filepick'){const files=[...e.target.files];e.target.value='';addFiles(files)}
});
function getSelectionForQuote(){
 const s=getSelection(),x=s?.anchorNode?.parentElement?.closest('[data-msg]'),y=s?.focusNode?.parentElement?.closest('[data-msg]');
 if(x&&x===y&&!s.isCollapsed)selection={key:x.dataset.msg,text:s.toString().trim().slice(0,1800)};
}
document.addEventListener('pointerdown',e=>{
 if(e.target.closest('[data-cmd=quote]')){getSelectionForQuote();e.preventDefault()}
 else selection=null;
});
document.addEventListener('selectionchange',getSelectionForQuote);
document.addEventListener('keydown',e=>{
 if(!session&&e.target.id==='pair'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();authorize();return}
 if(!session||e.isComposing||e.keyCode===229)return;
 if(modal){if(modal.type==='gallery'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}return}
 if(e.key==='Escape'){
  if(drawer||pop){if(!pop)drawer=false;pop='';rail()}
  else if(screen==='tasks')navigate(bot(),chatId,itemId);
 }else if(e.key==='Enter'&&e.target.id==='input'&&!e.shiftKey&&(!small.matches||e.ctrlKey||e.metaKey)){e.preventDefault();send()}
 else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&bot()){e.preventDefault();startDraft()}
});
$('modal').addEventListener('cancel',e=>{e.preventDefault();dismiss()});
let touch;
$('modal').addEventListener('touchstart',e=>{touch=modal?.type==='gallery'&&!modal.zoom&&e.target.closest('.artboard')&&e.touches.length===1?e.touches[0]:null},{passive:true});
$('modal').addEventListener('touchend',e=>{
 if(!touch||modal?.type!=='gallery')return;
 const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
 if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5){if(e.cancelable)e.preventDefault();step(dx>0?-1:1)}touch=null;
},{passive:false});
small.addEventListener('change',()=>{if(session){drawer=false;pop='';rail();topbar();fitInput()}});
// 浏览器有两种软键盘行为，可能缩小布局视口，也可能只缩小 visualViewport。
function revealInput(){
 if(modal?.type!=='decision')return;
 requestAnimationFrame(()=>{
  const el=document.activeElement,wrap=$('modal').querySelector('.inside');
  if(!el?.matches('.feedback')||!wrap?.contains(el))return;
  const a=el.getBoundingClientRect(),box=wrap.getBoundingClientRect();
  if(a.height<box.height-8&&(a.bottom>box.bottom-6||a.top<box.top+6))el.scrollIntoView({block:'nearest',behavior:'instant'});
 });
}
window.addEventListener('resize',()=>{fitInput();revealInput()});
$('modal').addEventListener('focusin',revealInput);
window.visualViewport?.addEventListener('resize',()=>{
 const v=window.visualViewport;
 if(v.scale===1&&document.activeElement.tagName==='TEXTAREA'&&innerHeight-v.height>100){
  document.documentElement.style.setProperty('--visible',Math.floor(v.height)+'px');
  if(modal){
   $('modal').style.bottom=Math.max(0,innerHeight-v.height-v.offsetTop)+'px';
   $('modal').style.top=Math.max(0,v.offsetTop)+'px';
   revealInput();
  }
 }else{
  revealInput();document.documentElement.style.removeProperty('--visible');$('modal').style.removeProperty('bottom');$('modal').style.removeProperty('top');
 }
});
// 即使本机进程已停止或浏览器刚从睡眠恢复，也不无限期保留先前画面。
function privacyWatch(){
 if(!session)return;
 const now=dateNow();
 if(now>=until)lock('登录已过期，请重新验证。');
}
setInterval(privacyWatch,5000);
for(const t of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(t,e=>{
 if(e.isTrusted){privacyWatch();human=true}
},{passive:true});

function invalidate(e){
 if(!session)return;
 const changed=e.code==='stale';
 const msg=changed?'事项已变化，请核对最新内容。':e.code==='access'||e.code==='denied'?'权限或会话已变化，请重新查看。':'内容已变化，请刷新。';
 if(!changed){for(const d of drafts.values())dropDraft(d);drafts.clear();decisions.clear();bots=[];epoch=0}
 if(record)decisions.delete(record.stamp);
 revision++;thread=record=null;drawn='';last=0;closeModal();clearFiles();
 for(const id of ['feed','rail','bar','dock'])$(id).replaceChildren();
 notify(msg);sync(true,true);
}
async function guardModal(){
 const m=modal;
 if(!m||m.sending||m.saving)return;
 if(m.type==='delivery')return checkReply();
 const panel=inspection();
 if(m.type==='details'&&panel&&m.stamp)return details(panel,true);
 const version=revision;
 const relevant=[m,...parents.map(p=>p.modal)].find(x=>x.stamp);
 try{
  if(relevant){
   const current=panel?.record||record;
   const d=await api('guard',{...(panel?.ctx||context()),stamp:relevant.stamp});
   if(!session||m!==modal||m.sending||version!==revision)return;
   if(d.pending!==current?.pending||JSON.stringify(d.files)!==JSON.stringify(current.files.map(f=>f.id)))throw {code:'stale'};
  }else if(m.type==='gallery'||m.type==='preview'){
   const x=await api('chat',context());
   if(!session||m!==modal||m.sending||version!==revision)return;
   const keys=new Set(x.entries.flatMap(y=>(y.files||[]).map(f=>f.id)));
   if(!(m.pics||[{id:m.file}]).every(f=>keys.has(f.id)))throw {code:'access'};
  }else{
   const h=await api('hello');if(!h.active&&session)lock('登录已过期。');
  }
 }catch(e){
  if(!session||m!==modal||m.sending||version!==revision)return;
  if(e.code==='stale'&&['decision','review'].includes(m.type)&&record?.questionKey){
   // 只有原题、选项、附件以及身份完全不变时才接受无关进度变更。
   const before=record;
   try{
    const v=await api('item',context());
    if(m!==modal||m.sending||version!==revision||!session)return;
    if(v.pending&&v.questionKey===before.questionKey&&v.replyReason===before.replyReason&&v.delivery===before.delivery&&
       v.missing===before.missing&&JSON.stringify(v.files)===JSON.stringify(before.files)){
     const draft=decisions.get(before.stamp);
     if(draft)decisions.set(v.stamp,draft);
     decisions.delete(before.stamp);record=v;
     if(m.type==='review'){closeModal(true);formNotice('事项已更新，草稿已保留，请重新预览。')}
     modal.stamp=v.stamp;last=0;
     return;
    }
   }catch{}
  }
  if(e.code==='stale'&&m.type==='review'&&m.payload){
   try{
    const v=await api('checkAnswer',m.payload);
    if(m!==modal||!session)return;
    if(v.verified){closeModal();notify('已在原事项读到本人的答复。');return sync(true,true)}
   }catch{}
  }
  if(['stale','access','denied','runtime'].includes(e.code))invalidate(e);
 }
}
let timer;
async function watch(){
 clearTimeout(timer);
 if(session&&!document.hidden&&!post&&!activeFetch){
  if(!modal)await sync(dateNow()-last>=12000);
  else await guardModal();
 }
 timer=setTimeout(watch,thread?.busy||thread?.receipt&&!['success','failed','refused'].includes(thread.receipt.status)?2000:5500);
}

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session){if(dateNow()>=until){lock('登录已过期。');return}lastService=dateNow();last=0;watch()}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
boot().finally(()=>{timer=setTimeout(watch,3000)});
