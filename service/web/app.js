
'use strict';
// 外观只属于当前站点。身份尚未恢复时也必须在首次绘制登录内容前选定配色。
const appearance=(()=>{
 const root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
 const key='orca.appearance',names={system:'跟随系统',light:'浅色',dark:'深色'};
 const valid=v=>v==='light'||v==='dark'?v:'system';
 const read=()=>{try{return valid(localStorage.getItem(key))}catch{return 'system'}};
 const scheme=document.querySelector('meta[name="color-scheme"]');
 const chrome=document.createElement('meta');chrome.name='theme-color';document.head.append(chrome);
 const icons={
  system:'<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M12 17v3m-4 0h8"/>',
  light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  dark:'<path d="M20.6 14A9 9 0 0 1 10 3.4 8.8 8.8 0 1 0 20.6 14Z"/>',
  look:'<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" stroke="none"/>'
 };
 const glyph=which=>`<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[which]}</svg>`;
 const button=()=>document.getElementById('appearance');
 let choice=read(),menu,reset=0;
 function reflect(){
  const el=button();
  if(el){
   const label='外观，'+names[choice];
   el.setAttribute('aria-label',label);el.title=label;el.setAttribute('aria-expanded',String(!!menu));
   el.querySelector('.appearance-value').textContent=names[choice];
  }
  if(menu)for(const item of menu.children)item.setAttribute('aria-checked',String(item.dataset.choice===choice));
 }
 function apply(next){
  choice=valid(next);
  const tone=choice==='system'?(system.matches?'dark':'light'):choice;
  if(root.dataset.scheme!==tone){
   // 抑制原有 hover 渐变在主题切换时扫过浅色。既有列表、焦点、图片与编辑器均不重建。
   if(root.dataset.scheme){
    root.setAttribute('data-recolor','');cancelAnimationFrame(reset);
    reset=requestAnimationFrame(()=>{reset=requestAnimationFrame(()=>root.removeAttribute('data-recolor'))});
   }
   root.dataset.scheme=tone;
   if(scheme)scheme.content=tone;
   chrome.content=tone==='dark'?'#181a1f':'#ffffff';
  }
  root.dataset.appearance=choice;reflect();
 }
 apply(choice);
 const follow=()=>{if(choice==='system')apply(choice)};
 if(system.addEventListener)system.addEventListener('change',follow);else system.addListener(follow);
 window.addEventListener('storage',e=>{if(e.key===key||e.key===null)apply(read())});
 window.addEventListener('pageshow',e=>{if(e.persisted)apply(read())});
 function close(back=false){
  if(!menu)return;
  menu.remove();menu=null;
  const el=button();el?.setAttribute('aria-expanded','false');
  if(back&&el?.isConnected)el.focus({preventScroll:true});
 }
 function place(){
  if(!menu)return;
  const el=button();
  if(!el||el.closest('[inert],[hidden]')||!el.getClientRects().length)return close();
  const r=el.getBoundingClientRect(),v=window.visualViewport,style=getComputedStyle(menu);
  const pad=side=>Math.max(10,parseFloat(style.getPropertyValue('--safe-'+side))||0);
  const l=(v?.offsetLeft||0)+pad('l'),t=(v?.offsetTop||0)+pad('t');
  const right=(v?.offsetLeft||0)+(v?.width||innerWidth)-pad('r'),bottom=(v?.offsetTop||0)+(v?.height||innerHeight)-pad('b');
  const above=r.top-t-6,below=bottom-r.bottom-6,up=above>=Math.min(150,menu.scrollHeight)||above>=below;
  menu.style.width=Math.max(1,Math.min(right-l,Math.max(208,r.width)))+'px';
  menu.style.maxHeight=Math.max(1,Math.min(bottom-t,Math.max(96,above,below)))+'px';
  menu.style.left=Math.max(l,Math.min(r.left,right-menu.offsetWidth))+'px';
  menu.style.top=Math.max(t,Math.min(up?r.top-6-menu.offsetHeight:r.bottom+6,bottom-menu.offsetHeight))+'px';
 }
 function focus(index){
  const row=menu.children[index];
  row.focus({preventScroll:true});
  const top=row.offsetTop,end=top+row.offsetHeight;
  if(top<menu.scrollTop)menu.scrollTop=top;
  else if(end>menu.scrollTop+menu.clientHeight)menu.scrollTop=end-menu.clientHeight;
 }
 function toggle(end){
  if(menu)return close(true);
  menu=document.createElement('div');menu.id='appearance-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','外观');
  menu.innerHTML=Object.keys(names).map(k=>`<button type="button" role="menuitemradio" tabindex="-1" data-choice="${k}">${glyph(k)}<span>${names[k]}</span>${icon('check',17)}</button>`).join('');
  document.body.append(menu);reflect();place();
  if(menu)focus(end??Object.keys(names).indexOf(choice));
 }
 document.addEventListener('click',e=>{
  if(e.target.closest('#appearance')){e.stopPropagation();toggle();return}
  const row=e.target.closest('#appearance-menu [data-choice]');
  if(!menu||!row||!menu.contains(row))return;
  e.stopPropagation();apply(row.dataset.choice);
  try{localStorage.setItem(key,choice)}catch{notify('当前浏览器无法保存外观，选择仅在此页生效。')}
  close(true);
 },true);
 function outside(e){if(menu&&!e.target.closest?.('#appearance,#appearance-menu'))close()}
 document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside,true);
 document.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  const k=e.key;
  if(!menu&&e.target===button()&&(k==='ArrowDown'||k==='ArrowUp')){
   e.preventDefault();e.stopImmediatePropagation();toggle(k==='ArrowDown'?0:2);return;
  }
  if(!menu)return;
  if(k==='Tab'){close(true);return}
  if(!['ArrowUp','ArrowDown','Home','End','Escape'].includes(k))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(k==='Escape')return close(true);
  const i=[...menu.children].indexOf(document.activeElement);
  focus(k==='Home'?0:k==='End'?2:(i+(k==='ArrowUp'?2:1))%3);
 },true);
 window.addEventListener('resize',place);
 window.visualViewport?.addEventListener('resize',place);window.visualViewport?.addEventListener('scroll',place);
 document.getElementById('rail').addEventListener('scroll',place);
 return {
  markup:`<button type="button" id="appearance" class="nav" aria-label="外观" aria-haspopup="menu" aria-expanded="false">${glyph('look')}<span class="nav-txt">外观</span><span class="appearance-value nav-txt"></span><span class="appearance-arrow nav-txt">${icon('down',14)}</span></button>`,
  sync(){reflect();place()},close
 };
})();

const $=id=>document.getElementById(id), small=matchMedia('(max-width:760px)');
const esc=v=>String(v??'').replace(/[\ue010\ue011]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const colors={other:['#309fa4','#256778'],chief:['#527bf5','#4145b9'],robot:['#25b5aa','#0c878d'],code:['#6586f3','#5352d6'],game:['#a17bf9','#7844d5'],design:['#519cff','#3661ea'],copy:['#efa64b','#e47628']};
glyphs.other=glyphs.bot||glyphs.robot;
const avatar=b=>`<span class="avatar" style="--from:${colors[b.icon][0]};--to:${colors[b.icon][1]}">${icon(b.icon,21)}</span>`;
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
const expandedBots=new Map(),previews=new WeakMap();
let session=false,busyLogin=false,bots=[],epoch=0,botId='',chatId='',itemId='',thread=null,record=null,screen='chat',tab='pending';
// Presentation hints come from this service. They confer no capabilities.
let loopback=false,lastService=0,view='',uncertain=false;
let hostNote='',parked=false,retryHello=false,helloPending=false,expiryWarned=false;
const pendingRequests=new Set();
// In-memory pending drafts only. A reload retains opaque check numbers, never
// text, quotes, file data, provider ids or native conversation/turn ids.
const outbox=new Map(),queries=new Map();
// A slow manual lookup and a live-refresh response can cross on the wire.
// Only the newest authorized server read can replace the conversation.
let lastRead=0;
function takeRead(t){
 const order=t.readOrder;
 delete t.readOrder;
 if(!Number.isSafeInteger(order))return true;
 if(order<lastRead)return false;
 lastRead=order;return true;
}
let sending=null;
let activeFetch=false,more=null,tasksFromNew=false,online=true,revision=0,post=false,last=0,human=true,gen=0,drawn='',folded=false,drawer=false,pop='',modal=null,toastTimer;
let back=0,olderHeight=0;
const drafts=new Map(),lastChats=new Map(),decisions=new Map(),objects=new Map();
const bot=()=>bots.find(b=>b.key===botId),chat=()=>bot()?.chats.find(c=>c.key===chatId);
const pending=()=>bots.reduce((n,b)=>n+b.items.filter(i=>i.pending).length,0);
const context=()=>({bot:botId,chat:chatId,item:itemId,epoch,...(back?{back}:{})});
const draftKey=()=>screen==='new'?(desk?'desk-new-':'new-')+botId:chatId;
const draft=()=>{const k=draftKey();if(!drafts.has(k))drafts.set(k,{text:'',files:[],officeNew:!!desk&&screen==='new'});return drafts.get(k)};
// 只持有当前受权页的两个百分比与原生时间，页面切换身份时立即丢弃。
const weekly=(()=>{
 const providers=['claude','codex'],names={claude:'Claude',codex:'Codex'};
 const logo={
__OWA_PROVIDER_MARKS__
 };
 const markup=`<div id="weekly" role="group" aria-label="周已用">
  <span class="week-label">周已用</span>
  ${providers.map(k=>`<button type="button" data-week="${k}" aria-label="${names[k]} 周用量"><svg aria-hidden="true" viewBox="0 0 24 24">${logo[k]}</svg><span>—</span></button>`).join('')}
  <button type="button" data-week="refresh" aria-label="刷新周用量，读取 Orca 记录">${icon('reset',16)}</button>
  <div id="week-tip" hidden role="tooltip"></div><span class="week-live" role="status" aria-live="polite"></span>
 </div>`;
 let grant=0,values={},pending=null,lastReadAt=0,expiry,tipTimer,pinned='',shown='';
 const button=k=>$('weekly')?.querySelector('[data-week="'+k+'"]');
 function hide(){
  clearTimeout(tipTimer);tipTimer=0;pinned=shown='';
  const t=$('week-tip');if(t){t.hidden=true;t.textContent=''}
 }
 function clear(){
  pending?.abort();pending=null;clearTimeout(expiry);hide();
  grant=lastReadAt=0;values={};
  if($('weekly')){$('weekly').remove();railHTML.footer=''}
 }
 function accept(snap){
  const allowed=snap.weeklyUsage===true&&snap.saved&&snap.bots.length?snap.epoch:0;
  if(allowed!==grant)clear();
  grant=allowed;
 }
 function available(){return !!grant&&grant===epoch&&savedBots&&bots.length&&session&&online}
 function visible(){return available()&&!parked&&!document.hidden&&!$('rail').inert&&!$('shell').classList.contains('fold')&&!!$('weekly')}
 function value(k){
  const r=values[k];
  return Number.isInteger(r?.used)&&r.used>=0&&r.used<=100&&Number.isSafeInteger(r.updatedAt)&&r.updatedAt>0&&
   Number.isSafeInteger(r.expiresAt)&&r.expiresAt>dateNow()?r:null;
 }
 const stamp=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
 function details(k){
  if(k==='refresh')return pending?'正在读取 Orca 周用量…':'刷新周用量 · 读取 Orca 记录';
  const r=value(k);
  return names[k]+(r?' 周已用 '+r.used+'%\n更新于 '+stamp(r.updatedAt):pending?' · 正在读取…':' · 暂无周用量');
 }
 function tip(k,feedback=''){
  const t=$('week-tip');if(!t||!visible())return;
  clearTimeout(tipTimer);tipTimer=0;shown=k;t.textContent=feedback||details(k);t.hidden=false;
  if(feedback){
   $('weekly').querySelector('.week-live').textContent=feedback;
   tipTimer=setTimeout(hide,3400);
  }
 }
 function paint(){
  const el=$('weekly');if(!el)return;
  clearTimeout(expiry);let end=Infinity;
  for(const k of providers){
   const b=button(k),r=value(k);
   b.querySelector('span').textContent=r?r.used+'%':'—';
   b.setAttribute('aria-label',details(k).replace('\n','，'));
   if(r)end=Math.min(end,r.expiresAt);
  }
  button('refresh').setAttribute('aria-busy',String(!!pending));
  button('refresh').setAttribute('aria-disabled',String(!!pending));
  if(shown&&!tipTimer)tip(shown);
  if(Number.isFinite(end))expiry=setTimeout(paint,Math.min(604800000,end-dateNow()+5));
 }
 async function load(manual){
  if(pending||!visible())return;
  const ctl=pending=new AbortController(),saved=grant;
  const timeout=setTimeout(()=>ctl.abort(),5500);
  hide();paint();
  if(manual)tip('refresh');
  let data=null;
  try{data=await api('weeklyUsage',{epoch:saved},false,false,ctl.signal)}
  catch(e){
   if(['usageDenied','access'].includes(e.code)&&pending===ctl){clear();return}
  }finally{clearTimeout(timeout)}
  if(pending!==ctl)return;
  pending=null;
  if(!available()||grant!==saved)return clear();
  lastReadAt=dateNow();values=data||{};paint();
  if(manual&&visible()){
   pinned='';
   const missing=providers.filter(k=>!value(k));
   const message=!data?'周用量刷新失败，请稍后重试':missing.length===2?'Orca 暂无可用的周用量':
    missing.length?names[missing[0]]+' 周用量暂不可用':'已读取 Orca 周用量';
   tip('refresh',message);
  }
 }
 function sync(){
  if(!visible()){hide();return}
  if(!lastReadAt||dateNow()-lastReadAt>=300000)void load(false);
 }
 const hit=e=>e.target.closest?.('#weekly [data-week]')?.dataset.week;
 $('rail').addEventListener('click',e=>{
  const k=hit(e);if(!k)return;
  e.stopPropagation();
  if(k==='refresh')return void load(true);
  if(pinned===k)return hide();
  pinned=k;tip(k);
 });
 $('rail').addEventListener('pointerover',e=>{const k=hit(e);if(k&&e.pointerType==='mouse'&&!pinned)tip(k)});
 $('rail').addEventListener('pointerout',e=>{
  const k=hit(e);
  if(k&&!pinned&&e.pointerType==='mouse'&&!tipTimer&&!button(k)?.contains(e.relatedTarget))hide();
 });
 $('rail').addEventListener('focusin',e=>{const k=hit(e);if(k&&e.target.matches(':focus-visible'))tip(k)});
 $('rail').addEventListener('focusout',e=>{if(hit(e))hide()});
 document.addEventListener('pointerdown',e=>{if(shown&&!hit(e))hide()},true);
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&shown){hide();e.preventDefault();e.stopImmediatePropagation()}
 },true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hide();else if(visible())paint()});
 return {clear,accept,sync,paint,markup:()=>available()?markup:''};
})();

function notify(s){
 if(!session||!online)return;
 clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;
 toastTimer=setTimeout(()=>$('toast').hidden=true,3700);
}
function errorText(e){return e?.seen?e.message:loopback?'本机连接中断，请检查本机服务。':'连接中断，请检查网络和家中服务。'}
const tagged=async r=>Object.assign(await r.blob(),{tag:r.headers.get('X-Orca-Picture')||''});
async function api(action,values={},long=false,partialItem=false,stop=null){
 const signingOut=action==='logout',usage=action==='weeklyUsage',started=gen;
 if(session&&!signingOut){
  privacyWatch();
  if(!session||started!==gen||(!online&&!['snapshot','chat','item'].includes(action)))throw Error();
  if((weak||needCheck||parked&&!fresh())&&['send','deliverReply','new','command','replay','redo','prepare'].includes(action))
   throw Object.assign(Error('网络未核对，未发送。草稿已保留。'),{seen:true,code:'halt'});
 }
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),long?110000:30000);
 const halt=()=>ctl.abort();
 if(stop?.aborted)halt();else stop?.addEventListener('abort',halt,{once:true});
 if(!signingOut)pendingRequests.add(ctl);
 try{
  // WebKit sends Origin: null on a no-referrer POST. Always retain the
  // server's exact Origin check. Callback parameters were removed at boot.
  const r=await fetch('/api',{method:'POST',cache:'no-store',mode:'same-origin',referrerPolicy:'same-origin',redirect:'error',signal:ctl.signal,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Orca-Tab':proof},body:JSON.stringify({...values,action,human})});
  if(signingOut)return r.ok||r.status===401;
  if(started!==gen)throw Error();
  // Only the service's explicit expiry ends a session. A captive portal or
  // intermediary error must never be treated as permission to show old data.
  if(session&&r.status===401){
   const expired=r.headers.get('Content-Type')?.includes('application/json')&&(await r.json().catch(()=>null))?.err==='expired';
   if(started===gen&&session){
    if(expired)lock('登录已失效，请重新验证。');
    else conceal();
   }
   throw Error();
  }
  if(!usage&&r.status===403&&session&&!r.headers.get('Content-Type')?.includes('application/json')){
   conceal();throw Error();
  }
  if(!r.ok&&['openUpload','appendUpload'].includes(action)&&!r.headers.get('Content-Type')?.includes('application/json')&&[413,429].includes(r.status)){
   throw Object.assign(Error(r.status===413?'传输分块被代理拒绝，请检查入口大小限制。':'请求频繁，请稍后点击发送续传。'),{code:r.status===413?'size':'busy',status:r.status,seen:true});
  }
  const binary=r.ok&&['file','chatFile'].includes(action)&&r.headers.get('Content-Type')==='application/octet-stream';
  if(!r.ok&&[502,503,504].includes(r.status)&&!r.headers.get('Content-Type')?.includes('application/json'))throw Object.assign(Error(),{gateway:true});
  const d=await (binary?tagged(r):r.json());
  if(started!==gen)throw Error();
  if(!usage)human=false;
  if(!r.ok){
   throw Object.assign(Error(d.message),{code:d.err,seen:true,status:r.status});
  }
  if(session&&['snapshot','grantBots'].includes(action)){
   if(!d.view||view&&view!==d.view||!Number.isFinite(d.until)){
    lock('登录状态已变化，请重新登录。');throw Error();
   }
   if(action==='grantBots'){changedLogin();clearAnswerCache()}
   view=d.view;until=Math.min(until,d.until);
  }
  if(session&&dateNow()>=until){lock('本次会话已到期，请重新登录。');throw Error()}
  if(!usage&&!weak&&!waking)lastService=dateNow();return d;
 }catch(e){
  if(stop?.aborted)throw Object.assign(Error('已停止读取。'),{seen:true,code:'halt'});
  // Usage failures are confined to the footer. Real session expiry still locks above.
  if(!usage&&session&&started===gen&&!signingOut){
   // 单个附件被拒，多数是文件刚被替换或移走。不据此清空草稿，改为重读列表和会话，
   // 由完整的权限核对决定是否已撤权。撤权时那次核对会照常清除。
   if(e.code==='denied'&&['file','chatFile'].includes(action)){
    e.code='asset';e.message='附件已变化或不在当前范围，正在刷新。';last=0;setTimeout(()=>sync(true,false));
   }
   if(['access','denied','runtime','preferences'].includes(e.code))conceal(true);
   else if(action==='deliverReply'&&e.seen&&e.code==='book')throw e; // 明确未投递，保留原表单
   else if(partialItem&&action==='item'&&e.seen&&e.code!=='offline'&&e.status!==403&&navigator.onLine!==false)throw e;
   // A single thumbnail can fail while chat is healthy. Keep its local retry
   // action; an offline event, failed scope check or the gap timer still masks it.
   else if(loopback && e.seen && e.code==='offline' && ['prepare','deliverReply','new','newOptions','setTuning','command','openUpload','send','redo','replay','grantBots'].includes(action)){
    // A failed issuer check must leave the local draft available to its owner.
   }else if((!loopback&&(e.code==='offline'||navigator.onLine===false))||
     (!['file','chatFile'].includes(action)&&(!e.seen||e.status>=500))){
    if(!transient(e)||!waking&&!briefGap())conceal();
   }
  }
  throw e;
 }finally{stop?.removeEventListener('abort',halt);pendingRequests.delete(ctl);clearTimeout(timer)}
}
// 退出、到期、撤权和授权范围变化时使用。同时作废在途读取，旧结果不能回填。
function clearFiles(){directoryViews.clear();openFolders.clear();vault={};endTransfer();leavePhotos();for(const key of [...objects.keys()])release(key)}
// 仅切换视图时使用。停止排队并允许失败项重试，已核对的缩略图留在页面内存。
function leavePhotos(){photoObserver.disconnect();pendingPhotos.clear();forgetFailed()}
function forgetDrafts(){
 gapPosition=null;
 resumeOffice=false;deskResume=null;deskChats.clear();closeDesk();resetPicker();
 for(const x of outbox.values()){dropDraft(x.m);pinSend(x,false)}
 outbox.clear();queries.clear();sending=null;
 for(const d of drafts.values())dropDraft(d);
 drafts.clear();clearAnswerCache();decisions.clear();replyJobs.clear();uncertain=false;
}
function clearView(){
 resetWake();
 leaveOffice(!resumeOffice);
 weekly.clear();hostNote='';
 appearance.close();
 tunes.clear();closeTune();closeSlash();
 switching=null;restoreEditor=false;
 revision++;gen++;activeFetch=false;more=null;post=false;online=false;
 for(const ctl of pendingRequests)ctl.abort();
 pendingRequests.clear();
 $('shell').hidden=true;
 hideName();railHTML={};heldName=null;listReady='loading';savedScroll={};workFolded=false;
 savedBots=false;selectionNotice='';drawer=false;pop='';bots=[];thread=record=null;drawn='';last=0;
 touch=selection=null;expandedBots.clear();foldedTasks.clear();lastChats.clear();
 clearTimeout(toastTimer);$('toast').hidden=true;
 for(const k of ['rail','bar','dock','feed','toast'])$(k).replaceChildren();
 closeModal();clearFiles();
}
function lock(msg=''){
 retryHello=false;
 lastRead=0;entry='';session=false;back=0;until=0;view='';botId=chatId=itemId='';epoch=0;screen='chat';tasksFromNew=false;
 forgetDrafts();clearView();
 sessionStorage.clear();proof=marker();sessionStorage.setItem('tab',proof);
 loginView(msg);
}

// Disconnection is not logout. Detach private DOM (including dialogs), stop all
// old work and keep only drafts and opaque targets until a fresh authorized read.
function conceal(revoked=false){
 if(!session)return;
 if(dateNow()>=until)return lock('本次会话已到期，请重新登录。');
 if(revoked){
  if(entry)entry='home';
  forgetDrafts();botId=chatId=itemId='';epoch=0;back=0;screen='chat';tasksFromNew=false;remember();
 }else{
  savePosition();
  if(sending){
   const x=sending;
   if(x.fresh&&x.creating)x.m.checkFirst=true;
   failSend(x,x.submitted?'连接中断，结果待核对。请勿重复发送。':x.creating?'创建结果待核对。':'上传已暂停，恢复后点发送续传。',x.submitted||x.creating,false);
   sending=null;
  }
  for(const x of outbox.values()){dropDraft(x.m);if(x.m?.quote)x.m.verifyQuote=true}
  for(const q of queries.values())if(q.pending){q.pending=false;q.label='查询中断 · 恢复连接后请重新查询，勿重复发送'}
  uncertain||=post||!!modal?.sending&&!modal.reply;
  resumeOffice||=!!office;
  if(desk)deskResume={id:desk.id,owner:desk.owner,chat:chatId,epoch};
  const reply=modal?.reply||(!modal&&cardForm()?.reply);
  if(reply&&!office)reply.position=replyPosition();
  for(const job of replyJobs.values())if(job.state==='sending'){
   job.state='unknown';job.due=0;
  }
  for(const d of drafts.values()){
   dropDraft(d); // Revoke local preview URLs. The selected File objects stay in memory.
   if(d.quote)d.verifyQuote=true;
  }
 }
 clearView();
 const gate=$('gate');gate.hidden=false;
 gate.innerHTML='<article class="login"><div class="brand">'+orca+'<span>Orca</span></div><h1>'+
  (revoked?'访问权限已变化':'连接暂时中断')+'</h1><p>'+
  (revoked?'已清除原内容和草稿。':'草稿和待发附件仅保留在当前页面，请勿刷新或关闭。')+
  '将自动重连并核对权限。'+
  '不会自动发送。</p>'+btn('retry','重新连接','primary')+btn('logout','退出登录')+'</article>';
}

function pruneDrafts(snap){
 const writable=new Set(),items=new Set();
 for(const b of snap.bots){
  if(b.paused)continue;
  writable.add('new-'+b.key);writable.add('desk-new-'+b.key);
  for(const c of b.chats)if(!c.closed)writable.add(c.key);
  for(const i of b.items)if(i.pending&&writable.has(i.chat))items.add(i.key);
 }
 for(const [owner,key]of deskChats)if(!snap.bots.some(b=>b.key===owner&&!b.paused&&b.chats.some(c=>c.key===key&&!c.closed&&!c.home)))deskChats.delete(owner);
 for(const [k,q]of queries)if(!writable.has(q.key))queries.delete(k);
 for(const [k,x]of outbox)if(!writable.has(x.key)){dropDraft(x.m);pinSend(x,false);outbox.delete(k)}
 for(const [k,d]of drafts)if(!writable.has(k)){dropDraft(d);drafts.delete(k)}
 for(const [item,job]of replyJobs){
  const b=snap.bots.find(b=>b.key===job.payload.bot);
  if(job.payload.epoch!==snap.epoch||!b||!writable.has(job.payload.chat)||(!b.itemsFailed&&!items.has(item)))replyJobs.delete(item);
 }
 if(snap.bots.every(b=>!b.itemsFailed))clearAnswerCache(items);
 for(const [stamp,d]of decisions){
  const b=snap.bots.find(b=>b.key===d.scope.bot);
  if(!writable.has(d.scope.chat)||!b||(!b.itemsFailed&&!items.has(d.scope.item)))decisions.delete(stamp);
 }
}
function checkQuote(where,t,i){
 const d=drafts.get(where.chat);
 if(!d?.verifyQuote||t.unavailable)return;
 delete d.verifyQuote;
 const q=d.quote;
 if(q){
  const src=q.item?(i?.key===q.item&&i.stamp===q.key?i:null):t.entries.find(e=>e.key===q.key);
  if(!src||q.file&&!src.files?.some(f=>f.id===q.file))d.quote=null;
 }
 if(online&&where.chat===draftKey())chips();
}

function loginView(msg='',verifying=false){
 $('gate').hidden=false;
 $('gate').innerHTML=`<article class="login sign-in">
  <div class="brand">${orca}<span>Orca</span></div>
  ${verifying?'<p role="status">正在确认统一登录…</p>':btn('login','统一登录','primary')}
  ${msg?`<p class="notice">${esc(msg)}</p>`:''}
 </article>`;
}
async function authorize(){
 if(busyLogin||helloPending)return;retryHello=false;busyLogin=true;
 try{
  const d=await api('start');
  const target=new URL(d.url);
  if(target.origin!=='__OWA_ISSUER__'||target.username||target.password)throw Error();
  location.assign(target.href);
 }catch(e){loginView(errorText(e))}
 finally{busyLogin=false}
}
async function boot(){
 if(helloPending||session||busyLogin)return;
 const hash=location.hash.slice(1);history.replaceState(null,'','/');
 const completing=hash==='finish';
 retryHello=false;helloPending=true;
 try{
  // Exchange a fresh callback even if a previous session has just expired.
  if(completing)loginView('',true);
  const h=await api(completing?'finish':'hello');
  until=h.until;loopback=h.entry==='loopback';
  document.title='Orca · '+(loopback?'本机对话':'私人对话')+' · V'+h.version;
  if(completing)return enter(true);
  if(hash==='failed'||hash==='check')return loginView('统一登录未完成。请在当前窗口使用原账号重新登录。动态码或恢复码只在统一登录页输入。');
  if(h.active)return enter(false);
  loginView();
 }catch{
  if(session)return;
  if(completing||hash==='failed'||hash==='check'){
   loginView('未能完成统一登录，请在当前窗口重新登录。');
  }else{
   // Only retry a read. Never replay a callback, submission or login gesture.
   retryHello=true;
   loginView('还未连上网页助手，将自动重试。');
  }
 }finally{helloPending=false}
}
// 首次显示只在一个地方决定。浏览器可能复制新标签的 sessionStorage，
// 所以普通打开不取上次目标。旧版的助手和会话键本身也只属于当次登录。
let entry='';
function enterPage(snap){
 const reloading=entry==='reload';
 recoverAnswers=reloading&&sessionStorage.getItem('pageScope')===snap.view;
 if(!recoverAnswers)clearAnswerCache();
 entry='';screen='tasks';tab='pending';tasksFromNew=false;botId=chatId=itemId='';
 if(!reloading)return;
 const get=k=>sessionStorage.getItem(k)||'',scope=get('pageScope');
 if(scope&&scope!==snap.view)return;
 const b=snap.bots.find(x=>x.key===get('bot')),page=get('screen');
 if(!b)return;
 const c=b.chats.find(x=>x.key===get('chat'));
 if(page==='chat'&&!c||page==='new'&&b.paused||!['chat','new','tasks'].includes(page))return;
 screen=page;botId=b.key;
 if(page==='tasks'){
  const filter=get('taskFilter');
  if(['pending','ongoing','other','done'].includes(filter))tab=filter;
  tasksFromNew=get('returnNew')==='1'&&!b.paused;
 }
 if(c&&page!=='new'){
  chatId=c.key;
  itemId=b.items.find(i=>i.chat===c.key&&i.key===get('item'))?.key||'';
 }
}
async function enter(fresh){
 if(fresh)changedLogin();else boundary=readBoundary();
 session=true;gen++;view='';online=true;expiryWarned=false;lastService=last=dateNow();
 const navigation=performance.getEntriesByType?.('navigation')[0];
 const reload=navigation?navigation.type==='reload':performance.navigation?.type===1;
 entry=!fresh&&reload?'reload':'home';
 loginView('',true);
 await sync(true,true);
 if(fresh&&session&&online){
  if(!savedBots&&!bots.length)await manage();
  else if(selectionNotice)notify(selectionNotice);
 }
}
function remember(){
 if(!session||desk)return;
 // pageScope 是快照中的登录范围标记，不参与认证。仅保存导航位置。
 for(const [k,v]of Object.entries({bot:botId,chat:chatId,item:itemId,screen,pageScope:view,taskFilter:tab,returnNew:tasksFromNew?'1':'0'}))sessionStorage.setItem(k,v);
 if(botId&&chatId)lastChats.set(botId,chatId);
}
function select(b,c,request=''){
 botId=b?.key||'';const rows=b?.chats||[];
 const found=rows.find(x=>x.key===c)||rows.find(x=>x.key===lastChats.get(botId))||rows.find(x=>x.home&&!x.closed)||rows.find(x=>!x.closed)||rows[0];
 if(chatId!==(found?.key||''))back=0;
 chatId=found?.key||'';
 const linked=(b?.items||[]).filter(i=>!i.limited&&i.chat===chatId);
 itemId=linked.find(i=>i.key===request)?.key||linked.find(i=>i.pending)?.key||linked.find(i=>!i.done)?.key||linked[0]?.key||'';
 remember();
}
function navigate(b,c,item=''){
 switching=null;restoreEditor=false;
 revision++;back=0;drawer=false;pop='';screen='chat';thread=record=null;drawn='';closeModal();leavePhotos();
 selection=null;select(b,c,item);expandedBots.set(botId,true);shell();revealHistory();sync(false,true);
}
function inbox(which='pending'){
 switching=null;restoreEditor=false;
 if(screen!=='tasks')tasksFromNew=screen==='new';
 revision++;drawer=false;pop='';tab=which;screen='tasks';closeModal();remember();shell();sync(true,true);
}
function adopt(snap){
 weekly.accept(snap);
 const note=typeof snap.notice==='string'?snap.notice:'';
 if(note&&note!==hostNote)notify(note);
 hostNote=note;
 if(epoch&&epoch!==snap.epoch)delete officePrefs.seen;
 if(officePrefs.seats){
  const keep=new Set(snap.bots.map(b=>b.officeId));
  for(const k of officePrefs.seats.keys())if(!keep.has(k))officePrefs.seats.delete(k);
 }
 if(desk){
  const next=officeBot(desk.id,snap.bots);
  if(!next||next.key!==desk.owner||!!next.paused!==desk.person.paused||
    screen==='chat'&&!next.chats.some(c=>c.key===chatId&&!c.home&&!c.closed))dismissDesk(false);
 }
 const recipients=screen==='new'?recipientState():null,recipientFocused=!!document.activeElement?.closest('.recipient');
 listReady='ready';
 pruneDrafts(snap);
 const before=botId+chatId+itemId,prevChat=botId+chatId,wasReady=!!bot(),prevPaused=bot()?.paused,wasClosed=chat()?.closed;
 if(epoch!==snap.epoch)clearFiles();bots=snap.bots;epoch=snap.epoch;savedBots=!!snap.saved;selectionNotice=snap.notice||'';prunePhotos();
 if(screen==='new'&&bots.length){
  botId=(bot()||bots.find(x=>!x.paused)||bots[0]).key;chatId=itemId='';remember();
 }else{if(screen==='new')screen='chat';select(bot()||bots.find(x=>x.icon==='design')||bots[0],chatId,itemId)}
 if(!expandedBots.size&&botId)for(const b of bots)expandedBots.set(b.key,b.key===botId);

 if(before!==botId+chatId+itemId||wasReady!==!!bot()||prevPaused!==bot()?.paused||wasClosed!==chat()?.closed){switching=null;restoreEditor=false;record=thread=null;drawn='';leavePhotos();closeModal();if(prevChat!==botId+chatId||wasReady!==!!bot()||prevPaused!==bot()?.paused||wasClosed!==chat()?.closed)compose()}
 if(screen==='new'&&recipients!==recipientState())refreshRecipient(recipientFocused);
}
async function sync(full=false,scroll=false){
 if(!session)return;
 if(activeFetch){more={scroll:scroll||!!more?.scroll};return}
 const now=revision,started=gen,read=readVersion,resume=!online,original=context();
 activeFetch=true;
 try{
  if(full||resume){
   const snap=await api('snapshot',{resume,...(office?{deskView:true}:{})});if(now!==revision||!session||read!==readVersion)return;
   if(inspection())return;
   if(epoch&&epoch!==snap.epoch){conceal(true);return}
   const first=!!entry;
   if(first)enterPage(snap);
   adopt(snap);last=dateNow();
   if(first&&!resume){
    $('gate').hidden=true;$('gate').replaceChildren();$('shell').hidden=false;
    shell();
   }
  }
  const c=chat();
  if((!office||desk)&&!resumeOffice&&c&&screen==='chat'){
   const where=context();
   const [t,i]=await Promise.all([api('chat',where),itemId?api('item',where):null]);
   if(now!==revision||!session||read!==readVersion||where.item!==itemId)return;
   if(inspection())return;
   if(resume&&t.unavailable)throw Error();
   if(!takeRead(t)){more={scroll:scroll||!!more?.scroll};return}
   checkQuote(where,t,i);
   if(i)for(const [stamp,d]of decisions)if(d.scope.item===i.key&&stamp!==i.stamp)decisions.delete(stamp);
   if(record&&i&&record.stamp!==i.stamp){
    if(modal?.type==='decision'||modal?.type==='gallery'){closeModal();notify('原事项已更新，请重新核对。')}
    leavePhotos();
   }
   // 已随会话读到的新状态直接用于侧栏，无需再等整批刷新。
   if(i&&i.key===where.item)mergeItem(bot()?.items.find(row=>row.key===i.key&&row.chat===where.chat),i);
   thread=t;record=i;mergeReceipts(where,t);
   if(!t.unavailable)keepListed('chat/'+where.chat,t.entries.flatMap(e=>e.files||[]));
   if(i)keepListed('item/'+i.key,i.files);
  }
  if(now!==revision||!session)return;
  if(resume){
   online=true;$('gate').hidden=true;$('gate').replaceChildren();$('shell').hidden=false;
   compose();
   if(original.bot&&(original.bot!==botId||original.chat!==chatId||bot()?.paused||chat()?.closed)){
    notify('原助手或会话已不可用，已清除对应草稿。请核对当前对话。');
   }else if(uncertain)notify('断线前的操作可能已送达，请先核对原对话。未自动重发。');
   uncertain=false;
   if(resumeOffice){resumeOffice=false;await showOffice();if(!session||!online)return}
  }
  if(!modal)rail();
  if(office&&(full||resume))refreshOffice();
  if((!office||desk)&&!$('dock').childElementCount&&screen==='chat')compose();
  if(!office||desk){topbar();paint(scroll);updateSend();if(screen==='chat')hydrate()}
  if(resume){acceptPicked();restorePosition();restoreReplyPosition();pollReply()}
 }catch(e){
  if(!session||now!==revision||read!==readVersion||transient(e)&&(waking||briefGap()))return;
  conceal(['denied','access','runtime'].includes(e.code));
 }finally{
  if(started===gen){loadTune();activeFetch=false;if(parked&&!entry&&!waking&&!document.hidden)wakePage();if(more){const next=more;more=null;sync(true,next.scroll)}}
 }
}
// “进行中”与助手树来自同一份经服务端授权的快照，沿用页面的刷新节奏。
let listReady='loading',workFolded=false,savedScroll={},railHTML={};
const listsComplete=()=>listReady==='ready'&&!bots.some(b=>b.itemsFailed);
const byUpdate=(a,b)=>b.when-a.when||b.number-a.number||a.key.localeCompare(b.key);
const workRows=()=>bots.flatMap(b=>b.items.filter(i=>i.working===true).map(i=>({...i,b}))).sort(byUpdate);
const workHeading=()=>icon('working',20)+'<span>进行中</span>';
function workPanel(rows){
 const count=rows.length;
 if(!listsComplete()){
  const loading=listReady==='loading';
  return [loading?`<div class="work-heading">${workHeading()}<small role="status">正在加载…</small></div>`:
   `<button class="work-heading retry" data-cmd="retry" aria-label="进行中未完整加载，点击重试">${workHeading()}<small>加载失败 · 重试</small></button>`,''];
 }
 const heading=workHeading()+`<span class="work-count">${count}</span>`;
 if(!count)return [`<div class="work-heading" aria-label="进行中 0 项">${heading}</div>`,''];
 const items=rows.map(i=>`<button data-cmd="inspect" class="work-item" data-id="${i.key}" data-bot="${i.b.key}" data-chat="${i.chat}" aria-label="${esc(i.title)}，${esc(i.b.name)}，查看详情">
  <span class="ellipsis nav-title">${esc(i.title)}</span><small>${esc(i.b.name)}</small></button>`).join('');
 return [`<button data-cmd="workToggle" class="work-heading" aria-expanded="${!workFolded}" aria-controls="workItems" aria-label="进行中，${count} 项">${heading}${icon(workFolded?'right':'down',16)}</button>`,
  items+(count>3?btn('workList','查看全部'+icon('right',14),'work-more'):'')];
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
const navKey=el=>el?.dataset.cmd?[el.dataset.cmd,el.dataset.bot||'',el.dataset.id||''].join('/'):el?.id||'';
// 保存各列表的首个可见条目及相对位移。隐藏或收起时不以零覆盖旧位置。
function railPosition(box,previous){
 if(!box?.clientHeight)return previous;
 const y=box.scrollTop;
 // 展开空间变大时，浏览器会把末页向前夹紧。用户未再滚动就保留原锚点。
 if(previous?.clipped===y&&Math.abs(box.scrollHeight-box.clientHeight-y)<=1)return previous;
 if(y<=2)return {y};
 const top=box.getBoundingClientRect().top;
 for(const row of box.querySelectorAll('button[data-cmd]')){
  const r=row.getBoundingClientRect();
  if(r.height&&r.bottom>top+1)return {y,key:navKey(row),offset:r.top-top};
 }
 return {y};
}
function restoreRailPosition(box,pos){
 if(!box?.clientHeight||!pos)return;
 const row=pos.key&&[...box.querySelectorAll('button[data-cmd]')].find(b=>navKey(b)===pos.key&&b.offsetHeight);
 const target=row?box.scrollTop+row.getBoundingClientRect().top-box.getBoundingClientRect().top-pos.offset:pos.y;
 box.scrollTop=target;
 pos.clipped=target>box.scrollTop+1?box.scrollTop:null;
}
// The scene publishes a sanitized selection. Resolve the opaque office id
// against this tab's authorized snapshot. No chat keys go back to the model.
let desk=null,deskResume=null;
const deskChats=new Map();
function officeBot(id,list=bots){
 const rows=id&&list.filter(b=>b.officeId===id);
 return rows?.length===1?rows[0]:null;
}
function deskName(b){
 return b.name+(bots.some(other=>other!==b&&other.name===b.name)&&Number.isSafeInteger(b.officeSlot)?' · 工位 '+(b.officeSlot+1):'');
}
function deskReset(){
 $('feed').hidden=false;
 switching=null;restoreEditor=false;revision++;back=0;olderHeight=0;thread=record=null;drawn='';
 selection=null;drawer=false;pop='';closeTune();closeSlash();closeRecipient();leavePhotos();
 editorSize.disconnect();$('feed').replaceChildren();$('dock').replaceChildren();$('bar').replaceChildren();
}
function closeDesk(){
 if(!desk)return;
 const {saved}=desk;
 desk=null;deskReset();
 const main=document.querySelector('main');
 main.hidden=true;$('feed').hidden=false;main.removeAttribute('aria-label');delete main.dataset.mode;
 $('deskWork')?.remove();$('deskResult')?.remove();
 if(!session)return;
 // Restore navigation, never an old transcript or an old authorization.
 const b=bots.find(b=>b.key===saved.bot),c=b?.chats.find(c=>c.key===saved.chat);
 screen=saved.screen;tab=saved.tab;tasksFromNew=saved.tasksFromNew;
 botId=b?.key||'';chatId=c?.key||'';back=c?saved.back:0;
 itemId=b?.items.find(i=>i.key===saved.item&&i.chat===chatId)?.key||'';
}
function dismissDesk(restore=true){
 if(!desk)return;
 const room=office,key=desk.id;
 try{room?.instance?.clearSelection()}finally{closeDesk()}
 if(!restore||!room||office!==room||!session||!online||document.hidden||modal||$('modal').open)return;
 // The scene owns its own selection and layout. Return keyboard focus only.
 if(room.instance?.focusPerson?.(key)===true)return;
 const root=room.host.shadowRoot||room.host;
 const opener=root.querySelector('[data-act=people]:not([hidden]):not([disabled])')||root.querySelector('[data-act=back]');
 if(!opener)room.host.tabIndex=-1;
 (opener||room.host).focus({preventScroll:true});
}
function deskSelection(officeId,p){
 // The scene clears its selection on visibilitychange, including the OS
 // camera/chooser round trip. Keep this one draft behind the privacy shield.
 if(!p&&document.hidden&&desk&&office&&session&&online){
  const m=drafts.get(draftKey());
  if(m&&(picked?.owner===m||m.loading||m.files.length||sending?.key===draftKey()&&sending.m?.files.length)){
   desk.returnFromFiles=epoch;return;
  }
 }
 if(!p||!officeId)return closeDesk();
 const b=officeBot(officeId);
 if(!session||!online||document.hidden||!office||!b||p.id!==officeId||!!b.paused!==p.paused)return closeDesk();
 if(desk?.id===officeId&&desk.owner===b.key){
  desk.person=p;deskPanels();return;
 }
 if(modal||$('modal').open)return;
 const saved=desk?.saved||{...context(),screen,tab,tasksFromNew,back};
 deskReset();
 desk={saved,id:officeId,owner:b.key,person:p};
 botId=b.key;chatId=itemId='';screen='new';
 const main=document.querySelector('main');main.hidden=false;
 if(!$('deskWork')){
  const jobs=document.createElement('section'),result=document.createElement('section');
  jobs.id='deskWork';jobs.tabIndex=0;jobs.setAttribute('aria-label','助手的工作');
  result.id='deskResult';result.setAttribute('aria-live','polite');
  $('bar').after(jobs);$('dock').before(result);
 }
 $('deskWork').scrollTop=0;
 shell();
 // Keep the software keyboard closed on touch selection. A live work
 // update never steals focus, closes a menu or replaces the editor.
 if(!small.matches&&!modal)$('input')?.focus({preventScroll:true});
}
function deskRow(r,i){
 const note=r.note?.text||r.branch||r.parent||'';
 const minutes=Number.isSafeInteger(r.minutes)&&r.minutes>=0?r.minutes:null;
 const stamp=r.note?.at||r.when;
 const time=Number.isFinite(stamp)&&stamp>=946684800000?when(stamp):'';
 const since=minutes==null?'':!minutes?'刚启动':minutes<60?minutes+' 分钟前启动':minutes<1440?Math.floor(minutes/60)+' 小时前启动':Math.floor(minutes/1440)+' 天前启动';
 const progress=[r.total?'子任务 '+r.done+'/'+r.total:'',since,time?(r.note?.at?'进展 ':'更新 ')+time:''].filter(Boolean).join(' · ');
 const pending=r.pending&&Number.isSafeInteger(r.number)&&bot().items.filter(item=>item.pending&&item.number===r.number).length===1;
 const more=i>=3&&r.number&&!r.note;
 return `<div class="desk-row"><span class="desk-num">${r.number?'#'+esc(r.number):icon('working',16)}</span><div class="desk-copy">
 <div><strong dir="auto">${esc(r.title)}</strong>${progress?'<time>'+esc(progress)+'</time>':''}</div>
 ${note?'<p dir="auto">'+esc(note)+'</p>':''}</div>${pending?btn('deskItem',bot().items.some(item=>item.number===r.number&&item.limited)?'查看原因':'去答复','desk-link',r.number):more?btn('deskNote','查看进展','desk-link',i):'<span class="desk-state">'+esc(r.state)+'</span>'}</div>`;
}
// 负责人一栏按事项，组员一栏按派工。每组都有标题和数量，需要你排最前。
function crewRow(w){
 const m=w.minutes,names={work:'正在做',rest:'暂歇',unknown:'状态未知',done:'刚完成',failed:'未完成'};
 const since=!Number.isSafeInteger(m)||m<0?'':!m?'刚开始':m<60?'已 '+m+' 分钟':m<1440?'已 '+Math.floor(m/60)+' 小时':'已 '+Math.floor(m/1440)+' 天';
 return `<div class="desk-row crew-row"><i class="crew-dot" data-state="${esc(w.state)}" aria-hidden="true"></i><div class="desk-copy"><div><strong dir="auto">${esc(w.title||'任务名未显示')}</strong><time>${esc([w.agent,w.number?'事项 #'+w.number:'',since].filter(Boolean).join(' · '))}</time></div></div><span class="desk-state">${esc(names[w.state]||'状态未知')}</span></div>`;
}
function deskGroups(p){
 const seen=new Set(),doing=[];
 p.work.forEach((r,i)=>{
  if(r.crew&&r.number){
   if(seen.has(r.number))return;
   seen.add(r.number);
   return doing.push(deskRow({...r,title:r.parent||r.title,parent:'',branch:'',minutes:null,state:'组员在做'},i));
  }
  doing.push(deskRow(r.own&&r.state==='进行中'?{...r,state:'本人在做'}:r,i));
 });
 const need=p.hold.filter(r=>r.pending),wait=p.hold.filter(r=>r.state==='等待中'),rest=p.hold.filter(r=>!r.pending&&r.state!=='等待中'),crew=p.crew||[];
 doing.push(...rest.map(r=>deskRow(r,-1)));
 const live=crew.filter(w=>['work','rest','unknown'].includes(w.state)).length;
 const group=(kind,name,n,html)=>html?`<section class="desk-group" data-kind="${kind}" aria-label="${name}"><h2>${name}<b>${n}</b></h2>${html}</section>`:'';
 return group('need','需要你',need.length,need.map(r=>deskRow(r,-1)).join(''))+
  group('doing','进行中',doing.length,doing.join(''))+
  group('crew','组员',live?live+' 人在岗':'刚结束',crew.map(crewRow).join(''))+
  group('wait','等待中',wait.length,wait.map(r=>deskRow(r,-1)).join(''));
}
function deskPanels(){
 if(!desk||!office||!online||!session)return;
 const b=officeBot(desk.id),p=desk.person;
 if(!b||b.key!==desk.owner||botId!==b.key||!p||p.id!==desk.id)return closeDesk();
 const main=document.querySelector('main'),jobs=$('deskWork'),fresh=screen==='new';
 // 进行中按事项去重计数。运行条数和会话只作为列表明细，不冒充事项数。
 const count=Number.isSafeInteger(p.active)?p.active:p.work.length,need=b.paused||p.partial?0:p.pending||0,status=b.paused?'已暂停':p.partial?'工作状态未知':count?'进行中 '+count:p.work.length?'对话中':p.hold.length?'等待中':p.state==='idle'?'空闲':'暂无进行中工作';
 const last=deskChats.get(botId),resume=fresh&&last&&b.chats.some(c=>c.key===last&&!c.closed&&!c.home);
 const mode=fresh?'new':desk.showWork?'jobs':'chat';
 main.dataset.mode=mode;main.setAttribute('aria-label',deskName(b)+' · '+(fresh?'新建会话':'对话'));
 const bar=avatar(b)+'<h1 class="ellipsis" dir="auto">'+esc(deskName(b))+'</h1>'+
  (need?'<span class="desk-state desk-need">需要你 '+need+'</span>':'')+
  (fresh?(need&&!count&&!p.work.length?'':'<span class="desk-state">'+esc(status)+'</span>')+(resume?btn('deskResume','继续会话','desk-link'):''):
   btn('deskToggle',desk.showWork?'返回对话':'工作 '+count,'desk-link')+ic('new','plus','新建会话'))+
  ic('deskClose','close','收起浮窗');
 if(desk.header!==bar){$('bar').innerHTML=bar;desk.header=bar}
 const rows=deskGroups(p);
 const body=rows||'<p class="desk-empty">'+(b.paused?'助手已暂停':p.partial?'工作列表暂不可用':p.state==='idle'?'目前空闲，可以直接发消息。':'暂无进行中的工作。')+'</p>';
 if(body!==desk.body){
  const y=jobs.scrollTop,focus=jobs.contains(document.activeElement)?document.activeElement:null;
  jobs.innerHTML=body;jobs.scrollTop=y;desk.body=body;
  if(focus&&!modal&&focus!==jobs)([...jobs.querySelectorAll('button')].find(v=>v.dataset.cmd===focus.dataset.cmd&&v.dataset.id===focus.dataset.id)||jobs).focus({preventScroll:true});
 }
 jobs.hidden=mode==='chat';$('feed').hidden=fresh?!$('feed').childElementCount:mode==='jobs';
 deskResults();
}
function deskResults(){
 const el=$('deskResult');
 if(!desk||!el)return;
 const m=screen==='new'&&drafts.get(draftKey());
 const actions=m?.checkFirst&&m.createId?
  btn('deskCheck',m.checking?'查询中…':'查询发送结果','desk-link','',!!m.checking||post)+
  (m.checkedChat?btn('deskView','查看原对话','desk-link'):'')+
  (m.canReset?btn('deskReset','已核对，重新准备','desk-link'):''):'';
 el.hidden=!actions;
 if(actions!==desk.actions){el.innerHTML=actions;desk.actions=actions}
}
function deskContinue(key){
 const b=officeBot(desk?.id),c=b?.chats.find(c=>c.key===key&&!c.closed&&!c.home);
 if(!desk||!c||b.paused||desk.owner!==b.key||post||modal)return;
 deskReset();desk.header='';desk.showWork=false;
 screen='chat';select(b,key);shell();sync(false,true);
}
async function deskAction(cmd,k,target,activation){
 if(!desk||!office||modal||!activation?.isTrusted||!target.isConnected||!target.closest('#officeRoom main'))return;
 const b=officeBot(desk.id),active=desk;
 if(!b||b.key!==desk.owner||botId!==b.key)return dismissDesk(false);
 if(cmd==='deskClose')return dismissDesk();
 if(cmd==='deskToggle'&&screen==='chat'){desk.showWork=!desk.showWork;deskPanels();return}
 if(cmd==='deskNote'){
  target.disabled=true;target.textContent='读取中…';
  try{await office.instance.loadProgress(desk.id,Number(k))}
  finally{if(desk===active&&target.isConnected){target.disabled=false;target.textContent='重查进展';notify('暂时没有可显示的进展。')}}
  return;
 }
 if(post||b.paused)return;
 if(cmd==='deskItem'&&!b.itemsFailed){
  const rows=b.items.filter(i=>i.number===Number(k)&&i.pending&&!i.done&&!i.snooze);
  const row=rows.length===1&&rows[0],c=b.chats.find(c=>c.key===row?.chat);
  if(row?.limited)return limitedItem(b.key,row.key);
  if(!row||!c)return notify('待办已更新，请查看收件盘。');
  return details({office:true,ctx:{bot:b.key,chat:c.key,item:row.key,epoch},b,c,row,opener:target});
 }
 if(screen!=='new')return;
 const m=draft();
 if(cmd==='deskResume')return deskContinue(deskChats.get(botId));
 if(cmd==='deskView')return deskContinue(m.checkedChat);
 if(cmd==='deskCheck'&&m.checkFirst)return deskInspect(m);
 if(cmd==='deskReset'&&m.canReset&&m.checkFirst){
  finishNew(botId,m);upNote(m,'已保留草稿，请核对模型再发送。');deskResults();updateSend();
 }
}

let office=null,officeGeneration=0,officePrefs={},resumeOffice=false;
async function deskInspect(m){
 if(!m.officeNew||!desk||m.checking||m.restoring||!m.checkFirst)return;
 m.checking=true;deskResults();updateSend();
 try{await inspectNew(m)}
 catch(e){
  if(desk&&m===drafts.get(draftKey()))upNote(m,'查询失败，请稍后再查，勿重复发送。',true);
  if(e.code==='stale'&&online)invalidate(e);
 }finally{delete m.checking;if(desk){deskResults();updateSend()}}
}
function leaveOffice(clear=false){
 officeGeneration++;
 if(clear)officePrefs={};
 if(!office)return;
 const old=office,main=document.querySelector('main');
 closeDesk();office=null;
 old.instance?.dispose();old.room.before(main);old.room.remove();main.hidden=false;$('feed').hidden=false;
 if(!clear&&!resumeOffice&&online&&session){shell();$('feed').scrollTop=old.offset}
}
// A receipt only labels the observed item version. Never change the pending set on delivery.
function officeReceipt(v){
 const job=replyFor(v),state=job?.receipt||job?.state||v.delivery;
 if(state==='queued')return '已排队 · 仍待处理';
 if(state==='accepted')return '已送达 · 仍待处理';
 if(state==='unknown')return '送达待核实，请勿重发';
 return replyNotice(state);
}
function officeRow(i){
 const seen=officePrefs.seen?.get(i.key);
 if(!seen||seen.when!==i.when||!i.pending)return i;
 return {...i,officeReply:officeReceipt(seen)};
}
function officeSnapshot(){
 if(officePrefs.seen){
  const live=new Set(bots.flatMap(b=>b.items.filter(i=>i.pending).map(i=>i.key)));
  for(const k of officePrefs.seen.keys())if(!live.has(k))officePrefs.seen.delete(k);
 }
 return {online:session&&online&&listReady==='ready',bots:bots.map(b=>({
  key:b.key,officeId:b.officeId,officeSlot:b.officeSlot,name:b.name,icon:b.officeRole||b.icon,
  paused:b.paused,rest:b.rest,itemsFailed:b.itemsFailed,items:b.items.map(officeRow),
  chats:b.chats.map(({key,closed,working,deskName})=>({key,closed,working,deskName}))
 }))};
}
function refreshOffice(){
 if(!office||!office.instance||document.hidden||!session||!online)return;
 try{
  office.instance.update(officeSnapshot());office.host.style.visibility='';
  if(!parked&&desk?.returnFromFiles!==undefined){
   const expected=desk.returnFromFiles,b=officeBot(desk.id);
   delete desk.returnFromFiles;
   if(expected!==epoch||!b||b.paused||b.key!==desk.owner||botId!==b.key||
      !office.instance.selectPerson(desk.id))closeDesk();
  }
 }
 catch{leaveOffice(true);notify('办公室暂不可用，请重新打开。')}
}
async function showOffice(){
 if(office||post||modal||!online||listReady!=='ready')return;
 const generation=++officeGeneration,start=gen;revision++;
 drawer=false;pop='';appearance.close();hideName();rail();
 const host=document.createElement('div');
 host.id='officeStage';host.textContent='正在进入办公室…';host.setAttribute('role','main');host.setAttribute('aria-label','办公室');
 host.style.cssText='flex:1;min-width:0;overflow:hidden;position:relative';
 const main=document.querySelector('main'),room=document.createElement('div'),offset=$('feed').scrollTop;
 room.id='officeRoom';main.hidden=true;main.before(room);room.append(host,main);
 office={host,room,offset};rail();
 const current=()=>officeGeneration===generation&&gen===start&&office?.host===host&&session&&online;
 const backToChat=()=>{if(!current())return;leaveOffice();rail();fitViewport();sync(true,false)};
 try{
  // Revalidate before drawing any names, including on a cached module import.
  const fresh=async()=>{
   try{return await api('snapshot',{resume:false,deskView:true})}
   catch(e){if(current())conceal(['access','denied','runtime','preferences'].includes(e.code));throw e}
  };
  const [{mount},snap]=await Promise.all([import('/office.js'),fresh()]);
  if(!current())return;
  privacyWatch();if(!current())return;
  if(epoch&&epoch!==snap.epoch){conceal(true);return}
  adopt(snap);last=dateNow();rail();
  if(document.hidden)host.style.visibility='hidden';
  host.textContent='';
  office.instance=mount(host,{snapshot:officeSnapshot(),onClose:backToChat,preferences:officePrefs,
   onSelect:(key,p)=>{if(current())deskSelection(key,p)},
   isHandling:()=>!!modal||!!post||!online||!session||[...replyJobs.values()].some(j=>j.state==='sending'),
   readWork:async (job,stop)=>{
    const expected=epoch;
    const valid=()=>current()&&expected===epoch&&!document.hidden&&!stop.aborted&&bots.some(b=>b.key===job.bot&&!b.paused&&!b.itemsFailed&&
     b.items.some(i=>i.key===job.item&&i.chat===job.chat&&i.working&&i.desk?.proof===job.proof));
    if(!valid())return null;
    const v=await api('item',{bot:job.bot,chat:job.chat,item:job.item,epoch,deskNote:job.proof},false,true,stop);
    return valid()&&v.key===job.item&&v.proof===job.proof?v.note:null;
   },
   onItem:(f,opener)=>{
    if(!current()||document.hidden||modal||post)return;
    const b=bots.find(x=>x.key===f.bot&&!x.itemsFailed);
    const c=b?.chats.find(x=>x.key===f.chat);
    const row=b?.items.find(i=>i.key===f.key&&i.chat===f.chat&&i.number===f.number&&i.pending);
    if(row?.limited)return limitedItem(b.key,row.key);
    if(!row||!c){notify('事项已更新，请从收件盘重新选择。');return sync(true,false)}
    return details({office:true,ctx:{bot:b.key,chat:c.key,item:row.key,epoch},b,c,row,opener});
   }
  });
  const previous=deskResume;deskResume=null;
  if(previous&&previous.epoch===epoch&&officeBot(previous.id)?.key===previous.owner&&office.instance.selectPerson(previous.id)){
   if(previous.chat)deskContinue(previous.chat);
  }else if(!desk)host.shadowRoot?.querySelector('[data-act=back]')?.focus({preventScroll:true});
 }catch{if(current()){leaveOffice(true);rail();notify('办公室加载失败，请重新打开。')}}
}
window.addEventListener('pagehide',e=>{if(!e.persisted)leaveOffice(true)});

// 按两个列表各自位于顶部时的行界分配手机侧栏。只响应内容和可用空间变化，滚动时不对齐。
function fitRailRows(frame){
 if(!small.matches||!frame.isConnected||!frame.clientHeight)return;
 const work=frame.firstElementChild,list=frame.lastElementChild,room=frame.clientHeight;
 const head=parseFloat(getComputedStyle(list).marginTop)+list.clientTop;
 const origin=list.getBoundingClientRect().top+list.clientTop-list.scrollTop;
 const first=list.querySelector('.group');
 // 以真实行底为界，取靠近三分之一的整行。窄短屏为下方第一行留出位置。
 let split=0;
 if(!work.hidden&&work.firstElementChild){
  const start=work.firstElementChild.getBoundingClientRect().top;
  const keep=first?Math.round(first.getBoundingClientRect().bottom-origin):0;
  const limit=Math.max(0,Math.floor((room-head)/2),room-head-keep);
  for(const row of work.children){
   const end=Math.round(row.getBoundingClientRect().bottom-start);
   if(split&&(end>limit||end+split>=2*room/3))break;
   split=Math.min(end,limit);
   if(split>=room/3)break;
  }
 }
 // 展开的会话有日期标题，不能把所有行当作等高。用内容坐标量行，忽略当前滚动量。
 const space=room-split-head;
 let last=0,rest=0;
 for(const row of list.querySelectorAll('.group,.days:not([hidden]) :is(h3,.row,.group-empty)')){
  const end=Math.round(row.getBoundingClientRect().bottom-origin);
  if(end>space){
   if(last)rest=space-last;
   break;
  }
  last=end;
 }
 const gap=split?Math.min(12,Math.floor(rest/3)):0;
 frame.style.setProperty('--rail-work-limit',split+'px');
 frame.style.setProperty('--rail-spacing',gap+'px');
 frame.style.setProperty('--rail-tail',rest-gap+'px');
}
const railSize=new ResizeObserver(()=>{
 const frame=$('rail').querySelector('.rail-lists');
 if(frame)fitRailRows(frame);
});

function rail(){
 const el=$('rail'),shell=$('shell'),compact=folded&&!small.matches;
 const priorFold=shell.classList.contains('fold'),previous=el.querySelector('.history');
 const progress=workRows(),total=listsComplete()?progress.length:null,count=listsComplete()?pending():null;
 const head=`<div class="mast"><div class="brand">${orca}<span>Orca</span></div>${ic('fold',small.matches?'close':'panel',small.matches?'关闭侧栏':compact?'展开侧栏':'收起侧栏','',20)}</div>
 <nav aria-label="主要操作"><button class="nav new" title="新对话" data-cmd="new">${icon('write',19)}<span class="nav-txt">新对话</span><kbd>⌘ K</kbd></button>
 <button class="nav office ${office?'selected':''}" data-cmd="office" title="办公室" aria-label="办公室">${icon('table',20)}<span class="nav-txt">办公室</span></button>
 <button class="nav need ${!office&&screen==='tasks'&&tab!=='ongoing'?'selected':''}" data-cmd="tasks" title="需要你" aria-label="需要你${count===null?'':'，'+count+' 件待处理'}">${icon('inbox',20)}<span class="nav-txt">需要你</span>${badge(count)}</button>
 ${compact?`<button class="nav work-shortcut ${!office&&screen==='tasks'&&tab==='ongoing'?'selected':''}" data-cmd="workList" title="查看进行中" aria-label="进行中${total==null?'':'，'+total+' 项'}">${icon('working',20)}${badge(total)}</button>`:''}</nav>`;
 const [heading,items]=compact?['','']:workPanel(progress);
 const tree=compact||!bots.length?'':'<h2 class="rail-caption">助手与会话</h2>'+bots.map(channelTree).join('');
 const footer=`<footer>${hostNote?`<p class="host-note">${esc(hostNote)}</p>`:''}${weekly.markup()}${appearance.markup}<button data-cmd="manage" title="管理助手" aria-label="管理助手" aria-haspopup="dialog" class="nav">${icon('tune',20)}<span class="nav-txt">管理助手</span><span class="nav-txt manage-arrow">${icon('right',16)}</span></button>
 <button class="mobile-reset" data-cmd="logout">${icon('back',16)} 退出登录</button></footer>`;
 const changed=!previous||railHTML.head!==head||railHTML.heading!==heading||railHTML.items!==items||
  railHTML.tree!==tree||railHTML.footer!==footer||railHTML.folded!==workFolded;
 if(changed&&previous&&!priorFold){
  savedScroll.history=railPosition(previous,savedScroll.history);
  savedScroll.work=railPosition($('workItems'),savedScroll.work);
 }
 shell.classList.toggle('fold',compact);shell.classList.toggle('open',drawer&&small.matches);
 $('curtain').hidden=!drawer||!small.matches;el.inert=small.matches&&!drawer;
 document.querySelector('main').inert=drawer&&small.matches;
 if(el.inert){hideName();appearance.close()}
 if(!changed){weekly.sync();return}
 const active=document.activeElement,focus=el.contains(active)?navKey(active):'';
 hideName();
 if(!previous){
  el.innerHTML='<div class="rail-top"></div><div class="work-section"></div><div class="rail-lists"><div id="workItems" role="region" aria-label="进行中事项"></div><div class="history" role="region" aria-label="助手与历史会话"></div></div>'+footer;
 }else if(railHTML.footer!==footer)el.querySelector('footer').outerHTML=footer;
 const headingBox=el.querySelector('.work-section'),list=el.querySelector('.history'),work=$('workItems');
 if(!previous||railHTML.head!==head){
  const top=el.querySelector('.rail-top');
  top.innerHTML=head;
  top.querySelector('nav .selected')?.setAttribute('aria-current','page');
 }
 headingBox.hidden=!heading;headingBox.classList.toggle('quiet',!total);
 if(!previous||railHTML.heading!==heading)headingBox.innerHTML=heading;
 work.hidden=!items||workFolded;
 if(!previous||railHTML.items!==items)work.innerHTML=items;
 if(!previous||railHTML.tree!==tree)list.innerHTML=tree;
 if(!previous){railSize.disconnect();railSize.observe(el);railSize.observe(list.parentElement)}
 fitRailRows(list.parentElement);
 railHTML={head,heading,items,tree,footer,folded:workFolded};
 if(total===0)savedScroll.work=null;
 if(!compact){
  restoreRailPosition(work,savedScroll.work);
  restoreRailPosition(list,savedScroll.history);
 }
 if(focus&&!el.inert&&!active.isConnected)
  [...el.querySelectorAll('button')].find(n=>navKey(n)===focus&&n.offsetHeight)?.focus({preventScroll:true});
 appearance.sync();weekly.paint();weekly.sync();
}
function revealHistory(){
 const node=$('rail').querySelector('.history [aria-current="page"]');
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
 if(desk)return deskPanels();
 const c=chat(),inbox=screen==='tasks';
 $('bar').innerHTML=`${inbox?ic('back','back','返回对话','return'):ic('drawer','menu','打开侧栏','phone',22)}
 <h1 class="ellipsis">${esc(inbox?(tab==='pending'?'需要你':'全部事项'):screen==='new'?'新对话':c?.title||'Orca')}</h1>
 ${!online?btn('retry','离线 · 重连','reconnect'):''}
 <div class="meta"><button class="reset" data-cmd="logout">${icon('lock',16)}退出登录</button></div>
 ${inbox?ic('office','table','办公室','phone',21)+ic('manage','tune','管理助手','phone',21):`<button type="button" data-cmd="tasks" class="ic phone mini-need" aria-label="需要你${listsComplete()?'，'+pending()+' 件待处理':''}">${icon('inbox',22)}${listsComplete()?badge(pending()):''}</button>`}`;
}
function empty(text,cmd,label){
 return `<div class="empty">${icon('inbox',35)}<p>${esc(text)}</p>${cmd?btn(cmd,label,'secondary'):''}</div>`;
}
const foldedTasks=new Set();
function requests(){
 const status=i=>i.pending?'pending':i.working?'ongoing':i.done?'done':'other';
 const tabs=[['pending','待处理'],['ongoing','进行中'],['done','已结束']];
 // 每栏数字与列表出自同一份快照。已结束另加 Orca 计数里未列出的较早部分。
 const totals={pending:0,ongoing:0,done:bots.reduce((n,b)=>n+(b.closedMore||0),0),other:0},older=totals.done;
 const groups=bots.map(b=>{
  const items=b.items.filter(i=>{const k=status(i);totals[k]++;return k===tab}).sort(byUpdate);
  if(!items.length)return '';
  const open=!foldedTasks.has(tab+b.key);
  const name=esc(b.name);
  return `<section class="taskgroup" aria-label="${name}">
    <h2><button data-cmd="collapseTasks" data-id="${b.key}" aria-expanded="${open}" aria-controls="rows-${b.key}">
      ${avatar(b)}<span>${name}</span><small>${items.length}</small>${icon('down',17)}</button></h2>
    <div class="taskrows" id="rows-${b.key}" ${open?'':'hidden'}>
    ${items.map(i=>{
     const note=i.pending?replyNotice(replyJobs.get(i.key)?.state):'';
     if(i.limited)return `<button class="taskrow" data-cmd="limited" data-id="${i.key}" data-bot="${b.key}"><span class="taskinfo"><strong>${esc(i.title)}</strong><span class="line"><i class="type">${esc(i.pending?i.kind:i.state)}</i>事项 #${i.number}</span></span><time>${when(i.when)}</time>${icon('right',18)}</button>`;
     const row=`<button class="taskrow" data-cmd="${tab==='ongoing'?'inspect':'origin'}" data-id="${i.key}" data-bot="${b.key}" data-chat="${i.chat}">
     <span class="taskinfo"><strong>${esc(i.title)}</strong><span class="line"><i class="type">${esc(i.pending?i.kind:i.state)}</i>事项 #${i.number}</span>${note?`<small role="status">${esc(note)}</small>`:''}</span>
     <time>${when(i.when)}</time>${icon('right',18)}</button>`;
     return !i.pending?row:`<div class="task-pair">${row}<button class="text-action" data-cmd="inspect" data-id="${i.key}" data-bot="${b.key}" data-chat="${i.chat}" aria-label="查看事项 #${i.number} 的详情">详情</button></div>`;
    }).join('')}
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
 <p class="limits">待处理、进行中和其他事项全部列出${ready&&older?'，已结束另有 '+older+' 项较早的记录未列出':''}。</p></section>`;
}
function collapseTasks(button,k){
 const rows=$('rows-'+k);
 if(!rows||screen!=='tasks')return;
 rows.hidden=!rows.hidden;button.setAttribute('aria-expanded',String(!rows.hidden));
 if(rows.hidden)foldedTasks.add(tab+k);else foldedTasks.delete(tab+k);
}

function inlineMd(s,depth=0){
 if(depth>3)return esc(s);
 const re=/\x60([^\x60\n]{1,2000})\x60|\[([^\]\n]{1,400})\]\(<?(https?:\/\/(?:[^\s<>()]|\([^\s<>()]{0,300}\)){1,2048})>?(?:[ \t]+"[^"\n]{0,200}")?\)|\*\*([^*\n]{1,1200})\*\*|__(.+?)__|https?:\/\/[^\s<>"\x60，。；！？【】（）]{1,2048}|(?<=\ue011)([ \t]*[|｜·、，,/][ \t]*)(?=\ue010)|\ue010(\d{1,3})\ue011/gi;
 const link=(label,url)=>publicHref(url)?`<button type="button" class="outlink" data-cmd="url" data-id="${esc(url)}" title="${esc(url)}">${esc(label)}</button>`:esc(label)+' [网址受限]';
 let o='',i=0;
 for(const m of s.matchAll(re)){
  o+=esc(s.slice(i,m.index));i=m.index+m[0].length;
  if(m[1])o+='<code>'+esc(m[1])+'</code>';
  else if(m[2])o+=link(m[2],m[3]);
  else if(m[4]||m[5])o+='<strong>'+inlineMd(m[4]||m[5],depth+1)+'</strong>';
  else if(m[6])o+='<span class="d-sep">'+esc(m[6])+'</span>';
  else if(m[7])o+=deliveryCard(m[7]);
  else{
   const url=m[0].replace(/[.,;!?*)\]]+$/,'');
   o+=link(url,url)+esc(m[0].slice(url.length));
  }
 }
 return o+esc(s.slice(i));
}
// 正文中的文件位置由服务端核验后换成编号，这里在原位置画出文件卡。
let cardScope=null;
function rich(text,owner=null,refs=owner?.refs){
 const outer=cardScope;cardScope=refs?.length?{refs,files:owner.files||[]}:null;
 try{return richBody(text)}finally{cardScope=outer}
}
function richBody(text){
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
 return thread?.busy?'<p class="waiting live">正在处理…</p>':'';
}
function pinSend(x,keep){
 if(x.fresh)return;
 const key='send-op/'+view+'/'+x.key+'/'+x.id;
 try{if(keep)sessionStorage.setItem(key,'1');else sessionStorage.removeItem(key)}catch{}
}
const pendingLabel='结果待核对 · 请勿重复发送';
const hasContent=m=>!!(m&&(m.text||m.files.length||m.quote||m.loading));
const here=x=>x.bot===botId&&x.key===draftKey()&&screen===(x.fresh?'new':'chat');
function showOutgoing(x,scroll=false){
 if(!session||!online||!here(x))return;
 drawn='';paint(scroll);
}
function mergeReceipts(where,t){
 const prefix='send-op/'+view+'/'+where.chat+'/';
 try{
  for(const key of Object.keys(sessionStorage)){
   if(!key.startsWith(prefix))continue;
   const k=key.slice(prefix.length);
   if(!/^[a-f\d-]{36}$/i.test(k)||outbox.has(k))continue;
   outbox.set(k,{key:where.chat,bot:where.bot,id:k,phase:'unknown',label:pendingLabel});
   drawn='';
  }
 }catch{}
 for(const d of t.receipts||[]){
  const x=outbox.get(d.id);
  const unresolved=['unknown','checking','unproven','fenced'].includes(d.status);
  if(!unresolved&&!queries.get(d.id)?.pending)queries.delete(d.id);
  if(!x||x===sending||x.key!==where.chat||x.bot!==where.bot||x.phase==='held')continue;
  if(x.phase==='failed'&&d.status==='refused')continue;
  if(unresolved){
   x.phase='unknown';x.label=d.label;
   if(!d.summary&&d.status==='fenced')x.preview='';
   continue;
  }
  pinSend(x,false);
  if(d.status==='refused'&&!d.received&&x.m){
   x.retryOf=x.id;x.reserved=true;failSend(x,'Orca 明确拒收，原稿已保留。',false,false);
   if(here(x)&&online&&draft().failedId===x.id)loadEditor(draft());
   continue;
  }
  if(d.received&&drafts.get(x.key)?.failedId===x.id){
   const kept=drafts.get(x.key);
   if(sameDraft(kept,x.m)&&!compositions.has($('input'))){
    const blank={text:'',files:[]};drafts.set(x.key,blank);if(here(x)&&online)loadEditor(blank);
   }else delete kept.failedId;
  }
  dropDraft(x.m);outbox.delete(x.id);
 }
}
function deliveryTag(d){
 if(!d)return '';
 const q=queries.get(d.id);
 const pending=!!q?.pending;
 let action='';
 if(d.resend)action=btn('retrySend','重新发送','text-action',d.id,!!post||!online||weak);
 if(d.recover)action+=btn('recoverSend','取回草稿','text-action',d.id);
 if(d.checkable||d.refresh||pending)action+=btn('querySend',pending?'查询中…':'查询发送结果','text-action',d.id,pending);
 if(d.original)action+=btn('showSend','查看原稿','text-action',d.id);
 const label=pending?'正在查询发送结果…':q?.label||d.label;
 return `<div class="delivery ${d.warn?'attention':''}" role="status" data-op="${esc(d.id)}"><span>${esc(label)}</span>${action}</div>`;
}
function outgoingRows(entries=[],receipts=[]){
 const linked=new Set(),byId=new Map(receipts.map(d=>[d.id,d]));
 const rows=entries.map(e=>{
  if(!e.outgoing)return e;
  linked.add(e.outgoing);
  return {...e,delivery:byId.get(e.outgoing)};
 });
 for(const x of outbox.values())if(here(x)&&!linked.has(x.id)){
  const d=byId.get(x.id),warn=['failed','unknown'].includes(x.phase);
  const knownFailure=x.phase==='failed'&&!!x.m&&!d?.received&&(!d||d.status==='refused');
  byId.set(x.id,{...d,id:x.id,label:x.label,warn,preview:x.preview,at:d?.at||x.at,
   recover:(x.phase==='held'||knownFailure&&drafts.get(x.key)?.failedId!==x.id)&&!!x.m,
   resend:knownFailure&&!x.fresh&&!!x.channelKey&&!chat()?.closed&&!bot()?.paused,
   refresh:x.phase==='unknown'&&!x.fresh,
   original:x.phase==='unknown'&&!!x.m&&x.m!==drafts.get(x.key)});
 }
 // Keep older unsuccessful attempts in the conversation where they
 // happened. Time is a layout hint only and cannot link a receipt.
 const pending=[];
 for(const d of byId.values()){
  if(linked.has(d.id))continue;
  const x=outbox.get(d.id);
  if(!x&&!d.unlinked&&!d.preview&&!d.checkable&&!queries.get(d.id)?.pending)continue;
  const uncertain=x?.phase==='unknown'||['unknown','unproven','fenced'].includes(d.status);
  const caption=uncertain&&!x?.fresh?'':d.preview||'';
  // When the original item is outside this window, keep the query with
  // its own timestamp, short browser reference and redacted excerpt.
  const short=x?.preview||d.summary||'';
  const detail=!caption?(d.at?when(d.at)+' 发出的消息':'上次发送记录')+' · '+d.id.slice(0,8)+
   (short?' · '+short.slice(0,96):' · 暂无对应的历史消息'):'';
  pending.push({key:'pending-'+d.id,type:'outgoing',me:true,caption,detail,delivery:d});
 }
 if(!pending.length)return rows;
 const at=row=>row.delivery.at||Number.MAX_SAFE_INTEGER;
 pending.sort((a,b)=>at(a)-at(b));
 let n=0;
 const result=[];
 for(const row of rows){
  while(n<pending.length&&at(pending[n])<row.when)result.push(pending[n++]);
  result.push(row);
 }
 return result.concat(pending.slice(n));
}
async function querySend(k){
 const where=context(),owner=gen,rev=revision;
 const candidate=outbox.get(k);
 if(!online||!session||screen!=='chat'||queries.get(k)?.pending||
   !(candidate&&here(candidate)&&candidate.phase==='unknown'||thread?.receipts.some(d=>d.id===k&&d.checkable)))return;
 const q={key:where.chat,bot:where.bot,pending:true};
 queries.set(k,q);showOutgoing(q);
 const current=()=>session&&online&&owner===gen&&queries.get(k)===q&&rev===revision&&here(q);
 try{
  let result=await api('chat',{...where,lookup:k});
  if(!current())return;
  let d=result.queried;
  if(!takeRead(result)&&thread){
   result=thread;d=thread.receipts.find(x=>x.id===k)||d;
  }
  if(!d||d.id!==k)throw Error('mismatched receipt');
  q.pending=false;
  if(d.status==='missing')q.label='未找到这次发送的记录。请核对原对话或原登录设备，勿重复发送。';
  else if(d.status==='fenced')q.label=d.label+'。请在 Orca 核对原会话，勿重复发送。';
  else if(['unproven','checking','unknown'].includes(d.status))q.label=d.label+'。请稍后再查，勿重复发送。';
  else if(result.unavailable)q.label=d.label+'。暂时无法读取历史，请稍后再查。';
  thread=result;mergeReceipts(where,result);
  if(!result.unavailable)keepListed('chat/'+where.chat,result.entries.flatMap(e=>e.files||[]));
  drawn='';paint();hydrate();updateSend();
  notify(q.label&&q.label.length>26?'查询完成，请查看原消息下方的结果。':q.label||'查询结果 · '+d.label);
 }catch(e){
  if(!current())return;
  const reason=e.seen&&e.message?e.message:'没有取得匹配的回执。';
  q.label='查询失败 · '+reason+(/稍后|再试/.test(reason)?'请勿重复发送。':'请稍后再查，勿重复发送。');
  notify('查询失败，请查看原消息下方的提示。');
 }finally{
  q.pending=false;
  if(current())showOutgoing(q);
  else if(owner===gen&&queries.get(k)===q)queries.delete(k);
 }
}
function pendingMarkup(e){
 return `<article class="mine provisional">${e.detail?'<small class="delivery-subject">'+esc(e.detail)+'</small>':''}${e.caption?'<div class="bubble">'+esc(e.caption)+'</div>':''}${deliveryTag(e.delivery)}</article>`;
}
function pendingStage(){
 const rows=outgoingRows();
 return rows.length?'<section class="thread">'+rows.map(pendingMarkup).join('')+'</section>':'';
}
function matchPictures(v){
 // 图片顺序不是答案依据，只有原题和文件名逐一对应时才启用快速选择。
 const q=v.q?.questions,pics=v.files.filter(f=>f.image&&!f.inline);
 if(!v.pending||replyBlocked(v)||pics.some(f=>!f.onQuestion)||q?.length!==1||q[0].multi||!pics.length||q[0].options.length!==pics.length)return null;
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
  const a=decisions.get(v.stamp)||{answers:[{picks:[],text:''}],note:'',scope:context()};
  a.answers[0].picks=!open&&a.answers[0].picks.includes(i)?[]:[i];
  decisions.set(v.stamp,a);drawn='';paint();
 }
 if(open&&modal?.type==='gallery')closeModal();
 if(i!==undefined&&cardForm()){
  const form=cardForm(),field=form.root.querySelector('input[name="case-q0"][value="'+i+'"]');
  if(field){field.checked=decisions.get(v.stamp).answers[0].picks.includes(i);captureDecision(form,true)}
  if(open)jump(0,form);
 }else if(open||i===undefined)decide();
}

function thumb(f,compact=false){
 const url=objects.get(f.id)?.url;
 return `<span data-photo="${f.id}" class="photo${compact?' compact':''}">${url?`<img decoding="async" src="${url}" alt="${esc(f.name)}">`:`<span class="loading">${icon('gallery',21)}<small>载入中</small></span>`}</span>`;
}
const missingLabel=v=>v.missing?`<div class="missing">${icon('paper',16)}<span>${v.missing} ${v.scene?'张过程图片暂不能显示':'件附件暂不能打开'}。${(v.lost||[]).map(f=>'<br>'+esc((f.name||'附件')+'　'+f.reason)).join('')}</span></div>`:'';
const extension=name=>(/\.([^.]{1,8})$/.exec(name)?.[1]||'文件').toUpperCase();
const weight=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(n<10485760?1:0)+' MB':(n/1073741824).toFixed(1)+' GB';
const modifiedLabel=m=>m?' · 修改于 '+new Date(m).toLocaleString('zh-CN',{hour12:false}):'';
const changeNote=f=>f.edited?' · '+f.edited+'有改动，下载的是当前版本':f.unsure?' · 修改时间未变，没有当时的版本可比对':'';
const fileMeta=f=>`${extension(f.name)} · ${weight(f.size)}${modifiedLabel(f.modified)}${changeNote(f)}`;
const fileButtons=f=>`<span class="d-acts">${f.preview?btn(f.image?'view':'preview','预览','',f.id):''}${btn('download','下载','',f.id)}</span>`;
function fileCard(f,label='',inline=false){
 const same=!label||label===f.name;
 const lead=inline&&f.image?`<button type="button" class="inline-delivery-thumb" data-cmd="view" data-id="${esc(f.id)}" aria-label="放大预览图">${thumb(f,true)}</button>`:`<i class="d-type" aria-hidden="true">${esc(extension(f.name).slice(0,4))}</i>`;
 return `<span class="deliver">${lead}<span class="d-text">${same?'':`<em>${esc(label)}</em>`}<b><bdi>${esc(f.name)}</bdi></b><small>${f.ref?esc(f.ref)+' · ':''}${esc(fileMeta(f))}</small></span>${fileButtons(f)}</span>`;
}
// Entries belong to the original message, never web storage.
const directoryViews=new Map();
function directoryOwner(id){
 // 事项题目里的文件夹。of 指向原事项，下载时仍按该事项的授权和版本核验。
 for(const item of [inspection()?.record,record])for(const r of item?.q?.refs||[]){
  const root=r.browse;if(!root)continue;
  if(root.id===id)return {...item,files:[root],of:item};
  for(const v of directoryViews.values())if(v.root===root.id&&v.items.some(x=>x.id===id))return {...item,files:v.items,of:item};
 }
 for(const m of thread?.entries||[]){
  for(const r of m.refs||[]){
   const root=r.browse;if(!root)continue;
   if(root.id===id)return {...m,files:[root]};
   for(const v of directoryViews.values())if(v.root===root.id&&v.items.some(x=>x.id===id))return {...m,files:v.items};
  }
 }
}
function inlineTime(f){return esc(modifiedLabel(f.modified))}
function directoryCard(f){
 const v=directoryViews.get(f.id),open=openFolders.has(f.id),id=esc(f.id);
 const label=v?.next!=null?v.items.length+' 项 · 还有更多':v?v.items.length+' 项':'文件夹';
 return `<span class="deliver folder explorer" data-dir="${id}"><i class="d-type" aria-hidden="true">目录</i><span class="d-text"><b><bdi>${esc(f.name)}</bdi></b><small>${label}${inlineTime(f)}${f.touched?' · 目录已变动，请核对各项':''}</small></span><span class="d-acts"><button data-cmd="listDir" data-id="${id}" aria-expanded="${open}">${open?'收起':'展开'}</button>${f.single?'':btn('zipDir','打包下载','',f.id)}</span><span class="d-inside" ${open?'':'hidden'}>${open?directoryBody(f.id):''}</span></span>`;
}
// 被文件规则拦下的件数和原因。规则只能在 Mac 上改，这里只作说明。
const heldNote=h=>'有 '+h.count+' 项被拦：'+h.why.map(w=>w.replace(/，已拦截。.*$/s,'')).join('；')+'。可在 Mac 的网页助手面板处理。';
function directoryBody(key){
 const v=directoryViews.get(key);if(!v)return '<small role="status">正在读取…</small>';
 const rows=v.items.map(f=>f.directory?directoryCard(f):f.reason?`<span class="deliver off"><span class="d-text"><b>${esc(f.name)}</b><small>${esc(f.reason)}${inlineTime(f)}</small></span></span>`:fileCard(f,'',f.image)).join('');
 return `<small>${v.single?'点文件可预览或下载，仅列可提供的项目':'仅列可交付项 · 打包限 64 MB、512 项、8 层'}</small>${v.held?'<small class="held">'+esc(heldNote(v.held))+'</small>':''}${rows||(!v.busy&&v.next==null&&!v.error?'<small>没有可提供的文件</small>':'')}${v.busy?'<small role="status">正在读取…</small>':v.error?'<small role="alert">'+esc(v.error)+'</small>'+btn('dirMore','重试','',key):v.next!=null?btn('dirMore','加载更多','',key):''}`;
}
async function listDir(button,key,more=false){
 const outer=button.closest('[data-dir]');if(!outer)return;
 const box=outer.querySelector(':scope > .d-inside'),toggle=outer.querySelector('[data-cmd=listDir]');
 const open=more||!openFolders.has(key);
 toggle.setAttribute('aria-expanded',String(open));toggle.textContent=open?'收起':'展开';box.hidden=!open;
 if(!open){openFolders.delete(key);box.replaceChildren();return}
 openFolders.add(key);
 const job=fileJob(key),held=vault,root=outer.parentElement.closest('[data-dir]')?.dataset.dir;
 const last=directoryViews.get(key);
 if(last?.busy){box.innerHTML=directoryBody(key);return}
 const v={items:more&&last?last.items:[],next:more?last?.next:0,root:directoryViews.get(root)?.root||key,busy:true,single:job.action==='file',held:more?last?.held:undefined};
 directoryViews.set(key,v);
 const render=()=>{
  if(held!==vault||!session||!directoryOwner(key)||directoryViews.get(key)!==v)return;
  for(const el of document.querySelectorAll('[data-dir="'+key+'"]')){
   const area=el.querySelector(':scope > .d-inside');
   if(openFolders.has(key)){const y=area.scrollTop;area.innerHTML=directoryBody(key);area.scrollTop=y}
   if(!v.busy&&!v.error)el.querySelector(':scope > .d-text small').textContent=v.items.length+' 项'+(v.next!=null?' · 还有更多':'')+modifiedLabel(job.file.modified)+(job.file.touched?' · 目录已变动，请核对各项':'');
  }
  hydrate();
 };
 render();
 try{
  const result=await askFile(job,{view:'list',cursor:v.next??0});
  if(session&&held===vault){v.items=v.items.concat(v.single?result.items.map(f=>f.directory?{...f,single:true}:f):result.items);v.next=result.next;if(result.held)v.held=v.held?{count:v.held.count+result.held.count,why:[...new Set([...v.held.why,...result.held.why])].slice(0,4)}:result.held}
 }catch(e){v.error=errorText(e)}
 finally{v.busy=false;render()}
}
async function zipDir(key){
 if(transfer)return notify('请先完成当前下载。');
 const job=fileJob(key),held=vault,t=transfer={name:job.file.name+'.zip',controller:new AbortController(),done:0,stop:false};
 job.stop=t.controller.signal;
 const live=()=>session&&held===vault&&!t.stop&&transfer===t;
 try{
  showTransfer(t);
  const {bundle,size,skipped,edited,held:barred}=await askFile(job,{view:'bundle'}),parts=[];
  for(let offset=0;offset<size;offset+=PIECE){
   if(!live())return;
   const data=await askFile(job,{view:'segment',bundle,offset});
   if(!live())return;
   if(data.size!==Math.min(PIECE,size-offset))throw Error('打包未完成');
   parts.push(data);t.done=Math.min(1,(offset+PIECE)/size);showTransfer(t);
  }
  if(!live())return;
  saveDownload(new Blob(parts,{type:'application/zip'}),t.name);
  const said=[barred?heldNote(barred):skipped?'已排除不在交付范围内的项目。':'',edited?'有 '+edited+' 件在交付后改过，打包的是当前版本。':''].filter(Boolean).join('');if(said)notify(said);
 }catch(e){if(live()&&e.code!=='halt')notify(errorText(e))}
 finally{if(transfer===t)endTransfer()}
}
function saveDownload(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);
 a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
const openFolders=new Set();
function folderCard(r){
 const files=(r.items||[]).map(id=>cardScope.files.find(f=>f.id===id)).filter(Boolean),open=openFolders.has(r.key),name=esc(r.name||'文件夹');
 const label=r.label&&r.label!==r.name?`<em>${esc(r.label)}</em>`:'';
 if(!files.length)return `<span class="deliver folder off"><i class="d-type" aria-hidden="true">目录</i><span class="d-text">${label}<b>${name}</b><small>${/pdf/i.test(r.name||'')?'没有可核验的 PDF 交付记录。请另附 PDF 或提供压缩包。':'没有可核验的逐件交付记录，请逐件附上或打包交付。'}</small></span></span>`;
 return `<span class="deliver folder"><i class="d-type" aria-hidden="true">目录</i><span class="d-text">${label}<b>${name}</b><small>${r.packed?'来自已交付 ZIP':'已交付'} · ${files.length} 件</small></span><span class="d-acts"><button data-cmd="folder" data-id="${esc(r.key)}" aria-expanded="${open}">${open?'收起':'展开'}</button></span><span class="d-inside" ${open?'':'hidden'}>${files.map(f=>fileCard(f)).join('')}${r.more?`<small>另有 ${r.more} 件未列出。</small>`:''}</span></span>`;
}
function toggleFolder(button,key){
 const box=button.closest('.folder')?.querySelector('.d-inside');if(!box)return;
 box.hidden=!box.hidden;button.textContent=box.hidden?'展开':'收起';button.setAttribute('aria-expanded',String(!box.hidden));
 if(box.hidden)openFolders.delete(key);else openFolders.add(key);
}
function deliveryCard(n){
 const r=cardScope?.refs[Number(n)];if(!r)return '';
 if(r.browse)return directoryCard(r.browse)+(r.packed?folderCard({...r,key:r.key+'-zip',name:r.name+'（ZIP 内）'}):'');
 if(r.folder)return folderCard(r);
 const f=r.id&&cardScope.files.find(x=>x.id===r.id);
 if(f)return fileCard(f,r.label,true);
 return `<span class="deliver off"><i class="d-type" aria-hidden="true">${icon('paper',16)}</i><span class="d-text">${r.label&&r.label!==r.name?`<em>${esc(r.label)}</em>`:''}<b>${esc(r.name||(r.label?'':'文件引用'))}</b><small>${esc(r.reason||'文件记录已变化，请刷新。')}${inlineTime(r)}</small></span></span>`;
}
// 引用和摘要中只写文件名。
const spoken=(text,o)=>String(text||'').replace(/\ue010(\d{1,3})\ue011/g,(_,n)=>{const r=o?.refs?.[n],f=r?.id&&o.files?.find(x=>x.id===r.id);return r?'「'+(f?.name||r.name||r.label||'文件')+'」':''});
function fileList(v,compact=false,all=false,card=false){
 const panel=inspection(),desk=card||panel?.office&&panel.record?.key===v.key;
 const pics=v.files.filter(f=>f.image&&!f.inline),named=v.files.filter(f=>(!f.image||f.inline)&&(desk||!f.folded)),mapped=compact?null:matchPictures(v);
 const shown=named.slice(0,all&&!desk?200:6),extra=named.length-shown.length;
 const more=!extra?'':desk?`<details class="desk-files"><summary>展开其余 ${extra} 件附件</summary><div class="d-list">${named.slice(shown.length).map(f=>fileCard(f)).join('')}</div></details>`:`<small class="hint">另有 ${extra} 件，请在「查看详情」中打开。</small>`;
 const grid=pics.map(f=>{
  const i=mapped?.get(f.id),selectable=i!==undefined;
  const on=selectable&&decisions.get(v.stamp)?.answers[0]?.picks.includes(i);
  const caption=selectable?`<i class="radio">${on?icon('check',13):''}</i><span class="ellipsis">${esc(v.q.questions[0].options[i].label)}</span>`:esc(f.name)+(f.edited?' · '+f.edited+'有改动':'');
  return `<div class="art ${on?'chosen':''}"><button class="picture" data-cmd="view" data-id="${f.id}" title="${esc(f.name)}" aria-label="放大${esc(f.name)}">
   ${thumb(f,compact)}<i>${icon('zoom',18)}</i></button>
   ${compact?'':btn(selectable?'selectPicture':'view',caption,'caption ellipsis'+(selectable?' choice-pic':''),f.id)}</div>`;
 }).join('');
 return (grid?`<div class="posters ${compact?'strip ':''}count${Math.min(4,pics.length)}">${grid}</div>`:'')+
 (shown.length?`<div class="d-list">${shown.map(f=>fileCard(f)).join('')}${more}</div>`:'')+missingLabel(v);
}
const precise=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
function info(v){
 if(v.waiting)return (v.reason||'原事项未提供等待原因。')+(v.wake?'　预计唤醒时间 '+precise(v.wake)+'。':'')+' 当前无需你回复。';
 if(v.snooze)return '已暂缓至 '+precise(v.snooze)+'。';
 if(v.pending&&replyBlocked(v))return '原题仍待处理。';
 if(v.pending&&!v.q&&v.replyReason)return v.replyReason;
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
const nativeHint='请在 Orca 桌面或已配对且显示此原请求的 Orca 手机端亲自确认。若系统要求本机确认，请回到 Mac 上操作。网页不能授予系统权限。';
const nativePending=v=>v.native||v===record&&!v.askedIn&&!!thread?.requiresMac;
const decideBtn=v=>v.pending&&v.q&&!replyBlocked(v)?btn('decide',nativePending(v)?'查看原请求':v.replyReason?'整理答复':v.review?.type==='approval'?'处理请求':v.review?.type==='acceptance'?'反馈验收':'回复问题','primary'):'';
const workStyle=document.createElement('style');workStyle.textContent=`
/* 顶栏保持原断点，高度与可点范围不受标题长度影响。 */
#bar>h1{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#bar>.meta,#bar>button,#bar .reset{flex:none;white-space:nowrap}
#bar .meta{align-items:center}
#bar .reset{min-height:40px}
#chat-log,#chat-info{display:contents}
#chat-work:empty{display:none}
#chat-work{min-width:0;overflow:clip}
#chat-work .live{color:#62728e}
#case-panel{--edge:#dfe8f4;--accent:#215ccc;min-width:0;flex:none;position:relative;border:1px solid var(--edge);border-radius:17px;background:#f6f9fe;overflow:hidden;overflow-anchor:none}
.case-head,.case-head h2,.case-link,.case-info,.case-meta,.case-search,.case-fold,.case-result,.case-number,.case-msg{display:flex;align-items:center}
.case-head{padding:5px 11px 5px 17px;border-bottom:1px solid var(--edge);min-height:46px;gap:9px;background:#f0f5fd}
.case-head h2{gap:7px;flex:none;font-size:14px;font-weight:600;color:#324968}
.case-head h2 svg{color:#5271aa}
.case-link{gap:2px;color:var(--accent);font-size:13px;font-weight:530;min-height:34px;padding:0 6px 0 9px;border-radius:9px;margin-left:auto;flex:none}
.case-link:hover{background:#e1ebfd}
.case-link:focus-visible{outline-offset:-2px}
.case-msg{min-width:0;gap:6px;flex:1;color:#516788;font-size:13px}
.case-msg button{color:var(--accent);font-weight:580;min-height:34px;flex:none}
.case-msg:not(:empty)+.case-link{padding-left:2px}
.case-scroll{height:var(--keep,auto);max-height:min(39dvh,320px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#ced9ea transparent}
.case-detail{padding:14px 17px 13px;overflow-wrap:anywhere;min-width:0}
.case-info{align-items:baseline;gap:10px;flex-wrap:wrap;row-gap:5px}
.case-info h3{margin:0;flex:1;min-width:min(170px,100%);font-size:16px;line-height:1.5;font-weight:610;color:#202e46}
.case-status{display:inline-flex;align-items:center;gap:5px;flex:none;border-radius:7px;font-size:12px;line-height:22px;font-weight:550;padding:0 8px;background:#e9eef6;color:#56657e}
.case-status[data-state=pending]{background:#fff0d1;color:#86530b}
.case-status[data-state=ongoing]{background:#dfebff;color:#225dc5}
.case-status[data-state=done]{background:#e3f4ec;color:#23735b}
.case-meta{margin:4px 0 0;font-size:12px;line-height:1.6;color:#64738c;gap:8px}
.case-meta b{font-weight:550;font-variant-numeric:tabular-nums}
.case-meta time{flex:none}
.case-meta .ellipsis{max-width:60%}
.case-detail .prose{margin-top:9px;color:#3c4a60;font-size:14px;line-height:1.65}
#case-panel .progress{padding:0;margin:12px 0 0;background:none;max-width:100%;border:0}
#case-panel .progress strong{font-size:12px;color:#526580;font-weight:500;display:flex;justify-content:space-between;gap:12px}
#case-panel .progress strong span{font-variant-numeric:tabular-nums;font-weight:590}
#case-panel .progress progress{display:block;margin:6px 0 0;height:5px}
#case-panel .decision{padding:0;margin-top:12px;background:transparent}
#case-panel .status-line{justify-content:flex-end}
#case-panel .status-line button{font-size:13px;padding:7px 13px;min-height:34px}
#case-panel .status-line .secondary{color:#40577b;border-color:#d6e0ef}
#case-panel .status-line .side-action{margin-right:auto}
#case-panel .decision .reason{font-size:13px}
#case-panel [inert] .status-line{opacity:.55}
#case-panel .posters{margin-top:12px}
#modal.modal-directory{width:min(560px,calc(100vw - 32px));height:min(672px,calc(var(--visible,100dvh) - 64px));max-height:calc(var(--visible,100dvh) - 32px);border-radius:21px;background:white;box-shadow:0 18px 72px #13203b24,0 2px 10px #13203b0a}
#modal.modal-directory::backdrop{background:#172c4f33;backdrop-filter:blur(2px)}
.modal-directory .modal-head{padding:16px 22px 10px}
.modal-directory .modal-head h2{font-size:18px;letter-spacing:0;outline:none}
#modal.modal-directory .inside{min-height:0;display:flex;flex-direction:column;overflow:hidden;padding:0;scrollbar-gutter:auto;flex:1}
.case-search{gap:10px;margin:0 20px 12px}
.case-search label{display:flex;align-items:center;gap:8px;height:40px;min-width:0;flex:1;padding:0 12px;color:#667997;background:#f4f7fb;border:1px solid #e6ebf2;border-radius:12px}
.case-search label:focus-within{border-color:#97b8f7;box-shadow:0 0 0 2px #3977ef15}
#case-search{min-width:0;flex:1;outline:none;background:none;border:none;padding:0;font-size:15px;color:#20314b;-webkit-appearance:none}
.case-search button{font-size:13px;min-height:40px;flex:none;color:#245dc4}
#case-results{min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#cdd8e8 transparent;padding:0 10px 14px;border-top:1px solid #e8edf5}
.case-group h3{font-size:13px;margin:0;position:sticky;top:0;z-index:1;background:white;color:#596a84;line-height:1.45}
.case-fold{width:100%;justify-content:flex-start;gap:7px;min-height:38px;font-size:13px;font-weight:550;padding:0 11px}
.case-fold small{font-size:12px;color:#73849c;font-weight:450}
.case-fold svg{margin-left:auto}
.case-fold[aria-expanded=false] svg{transform:rotate(-90deg)}
.case-result{width:100%;min-height:51px;padding:10px 12px;gap:10px;text-align:left;border-radius:11px;color:#26374d;justify-content:flex-start;align-items:flex-start}
.case-result .case-title{flex:1;min-width:0;white-space:normal;overflow-wrap:anywhere;font-size:14px;line-height:1.5}
.case-result .case-number{gap:4px;color:#6f7f98;font-size:12px;line-height:21px;font-variant-numeric:tabular-nums}
.case-result time{line-height:21px;font-size:12px;flex:none;color:#718199}
.case-result[aria-current=true]{color:#1a57c5;font-weight:580;background:#eaf2ff}
.case-result[aria-current=true] .case-number{color:inherit}
.case-result>svg{color:inherit;margin-top:2px}
.case-result:focus-visible,.case-fold:focus-visible{outline-offset:-2px}
.case-nothing{font-size:14px;text-align:center;color:#66768d;margin:36px 0}
@media(hover:hover){.case-result:not([aria-current=true]):hover{background:#f4f7fb}.case-fold:hover{color:#285aaa}}
@media(max-width:760px){
 .case-head{padding:3px 7px 3px 12px;gap:6px}.case-head h2{gap:5px;font-size:13px}
 .case-link,.case-msg button,.case-search button,.case-fold{min-height:44px}
 .case-detail{padding:12px}.case-info h3{font-size:15px}.case-info{gap:6px}.case-meta{margin-top:4px}
 #case-panel .status-line button{min-height:42px;padding-inline:11px}
 #case-panel .case-msg:not(:empty)~.case-link svg{display:none}
 #case-panel .case-head:has(.case-msg:not(:empty)) h2{display:none}
 #modal.modal-directory{width:100%;max-width:none;max-height:calc(var(--visible,100dvh) - 12px - env(safe-area-inset-top));height:min(82dvh,710px);margin:auto 0 0;border-radius:21px 21px 0 0;padding-bottom:env(safe-area-inset-bottom)}
 .modal-directory .modal-head{padding:10px 17px 7px}.case-search{margin:0 14px 10px}.case-search label{height:44px}
 #case-search{font-size:16px}.case-result{padding:10px 9px;gap:7px}.case-result time{display:none}
 #case-results{padding-inline:7px}
}
@media(max-height:400px){.modal-directory .modal-head{padding-block:3px}.case-search{margin-bottom:5px}.case-scroll{max-height:52dvh}}

/* 全部事项的分栏固定在顶部，只滚动下方列表。分栏自身不出现竖向滚动条。 */
.requests{padding-top:0}
.requests .tabs{position:sticky;top:0;z-index:2;background:#fff}
.tabs.four{overflow-y:hidden;scrollbar-width:none}
.tabs.four::-webkit-scrollbar{display:none}
.tabs.four button{margin-bottom:0}
`;document.head.append(workStyle);
// 所有状态都来自原会话获准的快照。切换意图与已展示的 record 分开，避免把旧操作发往新目标。
const relatedRows=()=>bot()?.items.filter(i=>!i.limited&&i.chat===chatId)||[];
const caseState=i=>i.pending?'pending':i.working?'ongoing':i.done?'done':'other';
const motionOff=matchMedia('(prefers-reduced-motion: reduce)');
// A tall chat draft or the phone keyboard can change the space available to the card.
if(window.ResizeObserver)new ResizeObserver(([entry])=>{
 const feed=entry.target,room=Math.floor(entry.contentRect.height);
 if(room>0)feed.style.setProperty('--case-room',room+'px');
}).observe($('feed'));
function arrive(el,kind,ms=180,offset=5,opacity=.45){
 if(!el||motionOff.matches||document.hidden||!el.animate)return;
 const a=el.animate([{opacity,transform:'translateY('+offset+'px)'},{opacity:1,transform:'translateY(0)'}],{duration:ms,easing:'cubic-bezier(.2,.7,.3,1)'});
 a.id=kind;
}
let switching=null,restoreEditor=false;
function showCaseState(){
 const node=$('case-message'),view=$('case-scroll');
 if(!node||!view)return;
 const job=switching,row=job&&relatedRows().find(v=>v.key===job.key);
 const status=row?row.key+'/'+!!job.failed:'';
 if(node.dataset.status===status)return;
 node.dataset.status=status;
 view.inert=!!row;
 view.setAttribute('aria-busy',String(!!row&&!job.failed));
 node.innerHTML=!row?'':job.failed?
  `<span class="ellipsis">#${row.number} 未加载</span>${btn('case-retry','重试','',row.key)}`:
  `<span class="ellipsis" title="${esc(row.title)}">正在加载 #${row.number}…</span>`;
}
async function switchCase(key){
 if(!session||!online||post||screen!=='chat'||!thread)return;
 const row=relatedRows().find(i=>i.key===key);
 if(!row)return;
 if(modal?.type==='directory')closeDirectory(true);
 if(modal)return;
 if(key===itemId&&record?.key===key){switching=null;showCaseState();return}
 if(switching?.key===key&&!switching.failed)return;
 if(cardForm()?.preparing)cardForm().interrupted=true;
 const job=switching={key},where={...context(),item:key},rev=revision;
 const live=()=>session&&online&&switching===job&&revision===rev&&screen==='chat'&&epoch===where.epoch&&chatId===where.chat&&botId===where.bot&&relatedRows().some(i=>i.key===key);
 showCaseState();
 try{
  const next=await api('item',where,false,true);
  if(!live())return;
  if(next.key!==key||next.number!==row.number||!next.stamp||!Array.isArray(next.files))throw Error();
  for(const [stamp,d]of decisions)if(d.scope.item===key&&stamp!==next.stamp)decisions.delete(stamp);
  keepListed('item/'+key,next.files);
  const changed=mergeItem(bot().items.find(i=>i.key===key&&i.chat===chatId),next);
  switching=null;record=next;itemId=key;remember();
  renderPanel(true);hydrate();if(changed&&!modal)rail();
 }catch(e){
  if(live()){job.failed=true;showCaseState()}
 }
}
function cardMarkup(v){
 const own=unasked(v),ui=answerMarkup(v,true),files=fileList(own,false,false,true);
 const many=own.files.length>2;
 return `<div id="decision" class="case-detail case-answer">
  <header class="case-title">
   <div class="case-info"><h3 dir="auto" title="${esc(v.title)}">${esc(v.title)}</h3><span class="case-status" data-state="${caseState(v)}">${esc(v.state)}</span></div>
   <div class="case-meta"><b>#${v.number}</b>·<span class="ellipsis">${esc(bot().name)}</span>${v.when?'·<time title="'+precise(v.when)+'">'+when(v.when)+'</time>':''}</div>
   ${ui.steps}
  </header>
  <div class="answer-scroll" tabindex="0" aria-label="事项 #${v.number} 的问题与附件">
   ${ui.body}${progressView(v.progress)}
   ${many?`<details class="case-files"><summary>查看更多附件（${own.files.length}）</summary>${files}</details>`:files}
   ${v.files.filter(f=>f.image).length>1?btn('pair',icon('compare',16)+'对比查看','side-action'):''}
  </div>
  <footer class="decision"><div class="status-line">${ui.foot}</div></footer>
 </div>`;
}
function caseMarkup(v){
 const original=v.q?rich(compactQuestion(v.q)||v.q.questions[0]?.title||'请确认这项工作。',v,v.q.refs):v.waiting?'':rich(v.note||v.description||'',v,v.note?v.noteRefs:[]);
 return `<div class="case-detail">
  <div class="case-info"><h3 dir="auto">${esc(v.title)}</h3><span class="case-status" data-state="${caseState(v)}">${esc(v.state)}</span></div>
  <div class="case-meta"><b>#${v.number}</b>·<span class="ellipsis">${esc(bot().name)}</span>${v.when?'·<time title="'+precise(v.when)+'">'+when(v.when)+'</time>':''}</div>
  ${original}${progressView(v.progress)}${fileList(v)}
  <div class="decision" id="decision"><div class="status-line">
   ${v.files.filter(f=>f.image).length>1?btn('pair',icon('compare',16)+'对比查看','side-action'):''}
   ${btn('details','查看详情','secondary')}${decideBtn(v)}</div>
   ${priorInfo(v)}${v.waiting||v.snooze||v.pending&&!v.q?`<p class="reason">${esc(info(v))}</p>`:''}
  </div></div>`;
}
function renderPanel(switched=false,force=false){
 const panel=$('case-panel');
 if(!panel)return;
 const rows=relatedRows(),v=record,entry=panel.hidden;
 if(!rows.length||!v||v.key!==itemId||!rows.some(i=>i.key===v.key)){
  panel.hidden=true;panel.replaceChildren();switching=null;
  if(modal?.type==='directory')closeModal();
  return;
 }
 if(switching&&!rows.some(i=>i.key===switching.key))switching=null;
 if(entry){
  panel.innerHTML=`<div class="case-head"><h2>${icon('paper',17)}关联事项</h2><span id="case-message" class="case-msg" role="status"></span>
  <button class="case-link" type="button" data-cmd="case-list" aria-haspopup="dialog"><span></span>${icon('right',15)}</button></div>
  <div id="case-scroll" class="case-scroll" tabindex="0"></div>`;
  panel.hidden=false;
 }
 const link=panel.querySelector('.case-link'),scroll=$('case-scroll');
 link.hidden=rows.length<=1;
 const label='全部事项（'+rows.length+'）';
 if(link.firstChild.textContent!==label)link.firstChild.textContent=label;
 const inline=!!(v.pending&&v.q&&!nativePending(v)&&!replyBlocked(v));
 const form=cardForm();
 // Thread reads and draft edits must not replace live form controls or reset the caret.
 const key=inline?JSON.stringify([v.key,v.stamp,v.answerBinding,v.replyReason,v.retryable,v.state,v.when,v.progress,bot().name]):'';
 if(!force&&form&&form.route.item===v.key&&form.stamp===v.stamp&&
    (form.reply&&['sending','unknown','refused'].includes(form.reply.state)||inline&&scroll._key===key&&form.draft===decisions.get(v.stamp))){
  showCaseState();return;
 }
 const markup=inline?cardMarkup(v):caseMarkup(v);
 if(force||scroll._markup!==markup||scroll._key!==key||inline&&form?.draft!==decisions.get(v.stamp)){
  const offset=scroll.scrollTop,prev=scroll.offsetHeight;
  const changed=scroll.dataset.item!==v.key;
  if(changed&&prev)scroll.style.setProperty('--keep',prev+'px');
  const focus=scroll.contains(document.activeElement)&&document.activeElement.dataset.cmd;
  scroll.classList.toggle('answering',inline);
  if(inline||scroll._key)scroll.style.removeProperty('--keep');
  scroll._key=key;scroll._markup=markup;scroll.dataset.item=v.key;scroll.innerHTML=markup;
  if(inline){
   bindAnswer(v,$('decision'),true);
   if(form?.route.item===v.key&&(form.stamp!==v.stamp||form.route.binding!==v.answerBinding))formNotice('原题、附件或目标已变化，请核对当前事项。',cardForm());
  }
  if(!modal&&['decide','details'].includes(focus))(scroll.querySelector('[data-cmd="'+CSS.escape(focus)+'"]')||scroll.querySelector('[data-cmd=details]'))?.focus({preventScroll:true});
  scroll.scrollTop=changed?0:offset;
  if(changed&&switched)arrive(scroll.firstElementChild,'case-detail',170,4,.72);
 }
 showCaseState();
 if(entry)arrive(panel,'case-panel');
 if(modal?.type==='directory'){
  if(link.hidden)closeModal();
  else if(modal.listKey!==JSON.stringify([itemId,rows]))renderDirectory();
 }
}
function locateCase(){
 const box=$('case-results'),selected=box?.querySelector('[aria-current=true]');
 if(!selected)return;
 const r=selected.getBoundingClientRect(),b=box.getBoundingClientRect();
 if(r.top<b.top+46||r.bottom>b.bottom-8)box.scrollTop+=r.top-b.top-Math.max(48,(b.height-r.height)/2);
}
function renderDirectory(locate=false){
 if(modal?.type!=='directory')return;
 const box=$('case-results'),q=$('case-search').value.trim().toLowerCase(),rows=relatedRows();
 const before=box.scrollTop,active=box.contains(document.activeElement)?navKey(document.activeElement):'';
 const visible=rows.filter(r=>!q||r.title.toLowerCase().includes(q)||('#'+r.number).includes(q));
 const sections=[['pending','待处理'],['ongoing','进行中'],['other','其他'],['done','已结束']];
 modal.listKey=JSON.stringify([itemId,rows]);
 $('modalTitle').textContent='全部事项（'+rows.length+'）';
 box.innerHTML=sections.map(([k,name])=>{
  const group=visible.filter(i=>caseState(i)===k).sort(byUpdate);
  if(!group.length)return '';
  const folded=!q&&modal.fold.has(k);
  const title=`${name}<small>${group.length}</small>${q?'':icon('down',16)}`;
  return `<section class="case-group"><h3>${q?'<span class="case-fold">'+title+'</span>':
   `<button class="case-fold" data-cmd="case-fold" data-id="${k}" aria-expanded="${!folded}" aria-controls="case-${k}">${title}</button>`}</h3>
   <div id="case-${k}" ${folded?'hidden':''}>${group.map(i=>`<button class="case-result" data-cmd="related" data-id="${esc(i.key)}" aria-current="${itemId===i.key}">
     <span class="case-number">#${i.number}</span><span class="case-title" dir="auto">${esc(i.title)}</span><time>${when(i.when)}</time>${itemId===i.key?icon('check',17):''}</button>`).join('')}</div></section>`;
 }).join('')||'<p class="case-nothing" role="status">没有匹配的事项</p>';
 box.scrollTop=modal.query===q?before:0;modal.query=q;
 if(locate)locateCase();
 if(active)[...box.querySelectorAll('button')].find(n=>navKey(n)===active)?.focus({preventScroll:true});
}
function openDirectory(){
 if(!session||!online||screen!=='chat'||modal||post||relatedRows().length<2)return;
 const focus=restoreEditor||document.activeElement===$('input');restoreEditor=false;
 openModal('directory','全部事项',`<div class="case-search"><label>
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg>
  <input type="search" id="case-search" placeholder="搜索标题或编号" aria-label="搜索标题或编号" autocomplete="off" maxlength="200"></label>
  <button data-cmd="case-locate">定位当前</button></div><div id="case-results" aria-label="本会话事项"></div>`);
 modal.restoreEditor=focus;modal.fold=new Set(caseState(record)==='done'?[]:['done']);
 $('modal').querySelector('.inside').removeAttribute('tabindex');
 renderDirectory(true);
 if(small.matches){$('modalTitle').tabIndex=-1;$('modalTitle').focus({preventScroll:true})}
 else $('case-search').focus({preventScroll:true});
 arrive($('modal'),'case-open',180,5,.22);
}
function closeDirectory(immediate=false){
 const d=$('modal'),m=modal;
 if(m?.type!=='directory')return;
 const done=()=>{
  if(m!==modal)return;
  closeModal();(m.restoreEditor?$('input'):document.querySelector('.case-link'))?.focus({preventScroll:true});
 };
 if(immediate||motionOff.matches||!d.animate||m.closing)return done();
 m.closing=d.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(4px)'}],{duration:90,easing:'ease-out'});
 m.closing.id='case-close';m.closing.onfinish=done;
}
$('modal').addEventListener('click',e=>{
 if(e.target!==$('modal')||modal?.type!=='directory')return;
 const r=e.target.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDirectory();
});
document.addEventListener('pointerdown',e=>{
 if(e.target.closest?.('.case-link'))restoreEditor=document.activeElement===$('input');
},true);

// 按消息键复用真实节点，保住已解码图片、浏览器选区、展开的详情和焦点。
function mountEntries(log,c){
 const rows=outgoingRows(thread.entries,thread.receipts),old=log._rows,seen=log._seen,existing=new Map([...log.children].map(el=>[el.dataset.row,el]));
 const prev=old?.at(-1);
 // 服务端流式修订会换键。同一时间的尾条原位更新，不把替换或向前翻页当作新回复。
 const tail=prev?rows.findLastIndex(e=>e.key===prev.key):-1;
 const append=!!old&&!thread.unavailable&&!olderHeight&&(tail>=0||!old.length);
 const scope=[!!c.closed,!!bot().paused,bot().icon,bot().name].join('|');
 let arrived=false;
 const retained=new Set(rows.map(e=>e.key));
 for(const [k,node] of existing)if(!retained.has(k))node.remove();
 let next=log.firstElementChild;
 for(const [index,e]of rows.entries()){
  const q=e.delivery&&queries.get(e.delivery.id);
  const mark=JSON.stringify(q?[e,q.pending,q.label]:e);
  let node=existing.get(e.key);
  if(!node||node._mark!==mark||log._scope!==scope){
   const open=node?.open,part=document.createElement('template');
   part.innerHTML=e.type==='outgoing'?pendingMarkup(e):entryMarkup(e).trim();
   const updated=part.content.firstElementChild;
   updated.dataset.row=e.key;updated._mark=mark;
   if(open&&updated.tagName==='DETAILS')updated.open=true;
   if(node){
    if(node===next)next=updated;
    node.replaceWith(updated);
   }
   node=updated;
  }
  if(node!==next)log.insertBefore(node,next);
  next=node.nextElementSibling;
  if(append&&index>tail&&!seen.has(e.key)&&!e.me&&!e.viewed&&e.type==='message'){
   arrive(node,'assistant-reply',200,4,.64);arrived=true;
  }
  seen.add(e.key);
 }
 log._scope=scope;log._rows=thread.unavailable?null:rows;
 if(seen.size>4000)log._seen=new Set(rows.map(e=>e.key));
 return arrived;
}
function setFragment(node,html){
 if(node._html===html)return;
 node._html=html;node.innerHTML=html;
}
function processing(){
 const host=$('chat-work'),markup=sendState();
 if(host._html===markup)return;
 host._exit?.cancel();host._exit=null;
 if(!markup&&!thread.busy&&host.firstElementChild&&!motionOff.matches&&host.animate){
  host._html='';host.inert=true;
  const gap=parseFloat(getComputedStyle(host.closest('.thread')).rowGap)||0;
  const animation=host._exit=host.animate([{opacity:1,height:host.offsetHeight+'px',marginBottom:'0px'},{opacity:0,height:'0px',marginBottom:-gap+'px'}],{duration:145,easing:'ease-out'});
  animation.id='work-out';
  animation.onfinish=()=>{if(host._exit===animation){host.replaceChildren();host.inert=false;host._exit=null}};
 }else{host.inert=false;setFragment(host,markup)}
}
function paintChat(feed,c,scroll,atEnd,before){
 let log=$('chat-log');
 const first=!log||log.dataset.chat!==chatId||log.dataset.bot!==botId;
 if(first){
  feed.innerHTML=`<section class="thread chat-thread"><div id="chat-limit" class="limits"></div><div id="chat-log"></div>
    <div id="chat-info"><div id="chat-work"></div><div id="chat-extra" style="display:contents"></div></div>
    <section class="linked" id="case-panel" aria-label="关联事项" hidden></section></section>`;
  log=$('chat-log');log.dataset.chat=chatId;log.dataset.bot=botId;log._seen=new Set();
 }
 const range=getSelection(),reading=!!range&&!range.isCollapsed&&log.contains(range.anchorNode);
 const looking=!first&&(!atEnd||reading)&&!scroll;
 const top=feed.getBoundingClientRect().top;
 const anchor=looking?[...log.children].find(n=>n.getBoundingClientRect().bottom>top):null;
 const y=anchor?.getBoundingClientRect().top;
 setFragment($('chat-limit'),`${thread.structured?`最近最多 ${200*(back+1)} 条事件`:'最近最多 100 条记录'}${thread.limited&&!thread.older?'，已达到读取上限':''}。${c.closed?'此对话已关闭，只读。':''}${thread.older?btn('older','加载更早的记录','text-action'):''}`);
 const arrived=mountEntries(log,c);
 processing();
 const vacant=!log.childElementCount&&!record?empty(thread.unavailable?'当前 Orca 接口未提供该段历史':'还没有可显示的消息'):'';
 setFragment($('chat-extra'),vacant+(thread.requiresMac?`<div class="macbox">${icon('lock',19)}<b>Orca 有原生请求。${esc(nativeHint)}</b></div>`:''));
 renderPanel();
 const lift=olderHeight?feed.scrollHeight-olderHeight:0;
 olderHeight=0;
 if(lift>0)feed.scrollTop=before+lift;
 else if(looking)feed.scrollTop=anchor?.isConnected?feed.scrollTop+anchor.getBoundingClientRect().top-y:before;
 else if(first||scroll||atEnd){
  const d=feed.scrollHeight-feed.clientHeight-feed.scrollTop;
  if(arrived&&!first&&!motionOff.matches&&d>0&&d<feed.clientHeight*.65)feed.scrollTo({top:feed.scrollHeight,behavior:'smooth'});
  else feed.scrollTop=feed.scrollHeight;
 }
}

// 侧栏详情独立于正在编写的对话。只有「回到原会话」才改变聊天目标。
function inspection(){
 return modal?.inspection||parents.find(x=>x.modal.inspection)?.modal.inspection;
}
// 不能在网页显示内容的事项，只说明编号、状态和原因。
function limitedItem(owner,key){
 const b=bots.find(x=>x.key===owner),i=b?.items.find(x=>x.key===key&&x.limited);
 if(!i){notify('事项已更新，请重新选择。');return sync(true,false)}
 openModal('limited','事项 #'+i.number,`<div class="inspector"><h2>${esc(i.title)}</h2><div class="by">${esc(b.name)}${i.when?' · '+precise(i.when):''}</div>
  <div class="now">${stateLabel(i)}<p>${esc(i.limited)}</p></div></div>`,btn('close','关闭','primary'));
}
function inspectWork(target,key){
 if(bots.find(x=>x.key===target.dataset.bot)?.items.some(i=>i.key===key&&i.limited))return limitedItem(target.dataset.bot,key);
 const b=bots.find(x=>x.key===target.dataset.bot),c=b?.chats.find(x=>x.key===target.dataset.chat);
 const row=b?.items.find(i=>i.key===key&&i.chat===c?.key&&(i.working||i.pending&&screen==='tasks'&&tab==='pending'));
 if(!row||!c){notify('事项已更新，请重新选择。');return sync(true,false)}
 return details({ctx:{bot:b.key,chat:c.key,item:row.key,epoch},b,c,row,opener:target});
}
function mergeItem(row,v){
 if(!row)return false;
 const fields=['pending','state','title','when','working','done','waiting','snooze','kind','questions'];
 if(!fields.some(k=>row[k]!==v[k]))return false;
 for(const k of fields)row[k]=v[k];
 return true;
}
function applyDetail(target,v){
 const b=bots.find(x=>x.key===target.ctx.bot);
 const row=b?.items.find(x=>x.key===v.key&&x.chat===target.ctx.chat);
 if(!row||target.ctx.epoch!==epoch)throw {code:'access'};
 const changed=mergeItem(row,v);
 if(record?.key===v.key)record=v;
 if(target.office){
  const {key,when,questionKey,delivery,stamp}=v;
  (officePrefs.seen??=new Map()).set(key,{key,when,questionKey,delivery,stamp});
  if(changed){last=0;rail()}
  refreshOffice();return;
 }
 if(changed){last=0;rail();topbar()}
 if(changed||record?.key===v.key)paint(false);
}
function returnToTask(target){
 const {ctx}=target,b=bots.find(x=>x.key===ctx.bot);
 if(epoch!==ctx.epoch||!b?.chats.some(c=>c.key===ctx.chat)||!b.items.some(i=>i.key===ctx.item&&i.chat===ctx.chat))return invalidate({code:'access'});
 navigate(b,ctx.chat,ctx.item);
}
function inspectionBody(target,v,compact=false){
  const owner=target?.b||bot(),channel=target?.c||chat();
  const section=(s,h)=>h?`<section><h3>${s}</h3>${h}</section>`:'';
  const restricted=target?.office&&v.pending&&nativePending(v);
  const prompt=restricted?'原生请求需本人确认。':target?.office&&v.pending&&!v.q?v.replyReason||'当前没有可核对的题目，请在 Orca 查看原事项。':info(v);
  const heading=`<h2>${esc(v.title)}</h2><div class="by">${esc(owner.name)} · ${esc(channel?.title)}${v.when?' · '+precise(v.when):''}</div>
   <div class="now">${stateLabel(v)}${rich(prompt,v,v.done&&v.note?v.noteRefs:[])}${priorInfo(v)}</div>${progressView(v.progress)}`;
  const about=`${section('事项说明',rich(v.description))}
   ${section('完成条件',rich(v.doneMeans))}`;
  const history=`${section('事项记录',(v.earlier?'<small>最近 60 条可核实记录</small>':'')+v.events.slice().reverse().map(e=>`<div class="log"><small>${e.me?'本人':esc(owner.name)}　${when(e.when)}</small>${rich(e.text,v,e.refs)}</div>`).join('')||'<p class="sub">尚未提供更多记录。</p>')}`;
  const links=(v.links||[]).map(u=>btn('url',esc(u),'link-out',u)).join('');
  if(compact)return `<details class="desk-detail"><summary>查看详情<span class="ellipsis">${esc(owner.name)} · ${esc(v.title)}</span></summary><div class="inspector">${heading}${about}${links}${history}</div></details>`;
  return `<div class="inspector">
   ${heading}
   ${restricted?`<p class="draft-reason">${esc(v.replyReason||nativeHint)}</p>`:''}
   ${target?.office&&v.pending&&['accepted','queued'].includes(replyFor(v)?.state||v.delivery)?`<p class="reason">${esc(officeReceipt(v))}</p>`:''}
   ${section('原题',v.q?rich(v.q.text,v,v.q.refs):'')}
   ${about}
   ${section('成果与附件',fileList(v,!!target,true)+links||'<p class="sub">暂无已关联的交付记录。</p>')}
   ${history}
  </div>`;
}
async function details(target=inspection(),auto=false){
 const old=target?.record||target?.row||record,at=revision;
 if(!old||target?.loading)return;
 if(target)target.loading=true;
 const again=modal?.type==='details'&&modal.stamp;
 const sc=again?$('modal').querySelector('.inside').scrollTop:0;
 if(!again){
  openModal(target?.office?'desk-loading':'details','事项 #'+old.number,'<p class="sub">正在核对原事项…</p>');
  modal.inspection=target;forgetFailed();
 }
 const view=modal;
 try{
  const v=await api('item',target?.ctx||context());
  if(at!==revision||modal!==view||!session)return;
  if(v.key!==old.key||v.number!==old.number)throw {code:'denied'};
  keepListed('item/'+v.key,v.files);
  if(target){
   if(auto&&old.stamp===v.stamp&&old.delivery===v.delivery&&old.when===v.when&&old.state===v.state&&old.pending===v.pending&&JSON.stringify(old.files)===JSON.stringify(v.files))return;
   target.record=v;applyDetail(target,v);
  }else{
   if(v.stamp!==old.stamp){leavePhotos();last=0}
   record=v;paint(false);
  }
  if(target?.office&&v.pending&&v.q&&!nativePending(v)&&!replyBlocked(v)){
   // The first visible panel is the shared editor. Do not leave a read-only parent behind.
   modal.type='desk-loading';decide();return;
  }
  const body=inspectionBody(target,v);
  const foot=btn('details','刷新','text-action')+(target?.office?btn('close','返回办公室','secondary'):btn('originHere','回到原会话',target&&!v.pending?'primary':'secondary')+(target?decideBtn(v):''));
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
 const panel=inspection(),item=panel?.record;
 const folder=directoryOwner(key);
 return item?.files.some(f=>f.id===key)?item:folder?.of?folder:panel?.office?null:messageForFile(key)||directoryOwner(key)||record;
}
const quoteBtn=(key,file=false)=>`<button data-cmd="${file?'quoteFile':'quote'}" data-id="${esc(key)}" class="quote-action" aria-label="${file?'引用文件':'引用消息或所选文字'}">${icon('back',14)}引用</button>`;

const quotable=f=>!directoryOwner(f.id)&&(!!f.ref||f.size<=8388608&&/\.(?:png|jpe?g|webp|gif|pdf|txt|csv|md|json|html?)$/i.test(f.name));
function mediaMarkup(e){
 const own=e.files.filter(f=>!f.inline),pics=own.filter(f=>f.image);
 return (pics.length?`<div class="posters media count${Math.min(pics.length,4)}">${pics.map(f=>`<div class="art"><button class="picture" data-cmd="view" data-id="${f.id}" aria-label="放大${esc(f.name)}">${thumb(f)}</button><div class="file-name"><span class="ellipsis">${f.ref?esc(f.ref)+' ':''}${esc(f.name)}</span>${quoteBtn(f.id,true)}</div>${f.copy?'<small class="copy-note">当时的预览副本</small>':''}</div>`).join('')}</div>`:'')+
 (pics.length>1?btn('pairPhotos','对比查看','secondary grant-inline',pics[0].id):'')+
 own.filter(f=>!f.image).map(f=>`<div class="record-file">${fileCard(f)}${quotable(f)?quoteBtn(f.id,true):''}</div>`).join('')+
 missingLabel(e);
}

function entryMarkup(e){
 if(e.type==='notice')return `<button class="item-note" data-cmd="related" data-id="${e.item}">${icon('paper',15)}<span class="ellipsis">事项 #${e.number} · ${esc(e.title)}</span><b>${esc(e.status)}</b>${icon('right',14)}</button>`;
 const media=mediaMarkup(e),cut=e.short?'<small class="hint">这条记录超过接口或页面的单条长度上限，仅显示部分内容。</small>':'';
 const text=e.scene?'<p class="scene-note">过程图片</p>':`<div class="message-body" data-msg="${e.key}">${rich(e.text,e)}</div>`;
 const q=!chat()?.closed&&!bot()?.paused&&e.text?quoteBtn(e.key):'';
 if(e.type==='report'){
  return `<details data-stable="${e.key}" class="report ${e.status==='未完成'?'warn':''}"><summary><span class="report-mark">${icon(e.status==='已完成'?'check':'paper',16)}</span><span class="report-label"><small>${esc(e.source)} · ${esc(e.status)}　${when(e.when)}</small><b>${esc(e.title)}</b></span>${icon('down',16)}</summary><div class="report-text">${text}${media}${cut}${q}</div></details>`;
 }
 if(e.me)return `<article class="mine"><div class="bubble">${text}${cut}${media}</div>${deliveryTag(e.delivery)}${q}</article>`;
 return assistant(text+cut+media+q,e.when,'chat-message');
}
function chooseQuote(key,isFile=false){
 if(screen!=='chat'||!chat()||chat().closed||bot()?.paused)return;
 const x=isFile?fileOwner(key):thread.entries.find(m=>m.key===key);
 if(!x)return;
 const file=isFile?x.files.find(f=>f.id===key):null;
 if(isFile&&!file)return notify('附件已更新，请刷新后重试。');
 if(file&&draft().files.length>=UP_COUNT)return notify('含引用最多 20 件附件。');
 if(file&&draft().files.reduce((n,x)=>n+x.size,file.size)>UP_TOTAL)return notify('含引用的附件合计最多 2 GiB。');
 const picked=!isFile&&selection?.key===key?selection.text:'';
 const snippet=picked||spoken(x.text,x)||x.title||'';
 delete draft().failedId;
 draft().quote={key:x===record?record.stamp:x.key,item:x===record?record.key:'',file:file?.id||'',size:file?.size||0,text:picked.slice(0,1800),title:x.me?'本人':x.source||bot().name,caption:file?file.name:snippet.slice(0,160)};
 draft().nonce=null;selection=null;closeModal();chips();$('input')?.focus({preventScroll:true});
}
function renderQuote(){
 const q=draft().quote;
 if(!q||draft().verifyQuote)return '';
 const picture=objects.get(q.file)?.url;
 return `<div class="quote-strip">${picture?`<img src="${picture}" alt="">`:''}<div><b>回复 ${esc(q.title)}</b><p class="ellipsis">${esc(q.caption)}</p></div>${ic('unquote','close','取消引用','',16)}</div>`;
}

// 只在页面内存缓存缩略图。键是服务端按登录、授权批次、助手、会话、来源记录和文件版本签发的
// 不透明标识，图片换版后标识随之改变。只有当前列表仍列出该标识时才会显示。
// 读取原图、预览、下载、发送引用都会回到服务端重新核对。
const PHOTO_COUNT=90,PHOTO_BYTES=48*1024*1024,PHOTO_EAGER=30,PHOTO_MARGIN=480;
const pendingPhotos=new Set();
let photoBusy=false,photoBytes=0,vault={},reading=null;
const photoObserver=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){pendingPhotos.add(e.target.dataset.photo);photoObserver.unobserve(e.target)}
 pumpPhotos();
},{rootMargin:PHOTO_MARGIN+'px 0px'});
function release(key){
 const old=objects.get(key);if(!old)return;
 if(old.url)URL.revokeObjectURL(old.url);photoBytes-=old.bytes;objects.delete(key);
}
function forgetFailed(){for(const [key,img]of objects)if(!img.url)release(key)}
function dropPhotos(test){
 for(const [key,img]of objects)if(test(key,img))release(key);
 if(reading&&test(reading.key,reading))reading.dropped=true;
}
// 某条来源的最新列表不再包含的图片立即清除，包括正在读取的。
function keepListed(origin,files){
 const listed=new Set(files.map(f=>f.id));
 dropPhotos((key,img)=>img.origin===origin&&!listed.has(key));
}
// 助手、会话或事项移出授权范围后，不再保留它们的图片。
function prunePhotos(){
 const live=new Set();
 for(const b of bots)for(const c of b.chats)live.add([b.key,c.key,'chat/'+c.key].join());
 const partial=new Set(bots.filter(b=>b.itemsFailed).map(b=>b.key));
 for(const b of bots)for(const i of b.items)live.add([b.key,i.chat,'item/'+i.key].join());
 dropPhotos((_,img)=>!live.has([img.bot,img.chat,img.origin].join())&&!(partial.has(img.bot)&&img.origin.startsWith('item/')&&live.has([img.bot,img.chat,'chat/'+img.chat].join())));
}
function photoSource(key){
 const owner=fileOwner(key),file=owner?.files.find(f=>f.id===key);
 if(!file?.image)return null;
 const scope=inspection(),from=owner.of||owner,side=scope?.record===from,item=side||from===record,where=side?scope.ctx:context();
 return {key,file,bot:where.bot,chat:where.chat,origin:item?'item/'+owner.key:'chat/'+where.chat,stamp:owner.stamp,
  action:item?'file':'chatFile',body:{...where,message:owner.key,stamp:owner.stamp,file:key}};
}
function hydrate(){
 if(!session||!online)return;
 photoObserver.disconnect();
 let eager=0;
 for(const node of document.querySelectorAll('[data-photo]')){
  const key=node.dataset.photo,img=objects.get(key);
  if(img){objects.delete(key);objects.set(key,img);attachThumb(node,img);continue}
  if(node.closest('#modal')&&eager++<PHOTO_EAGER)pendingPhotos.add(key);else photoObserver.observe(node);
 }
 pumpPhotos();
}
// 数量和字节都有上限。先移除页面上没有的，再移除远离可见区的，后者滚回时重新读取。
function trimPhotos(){
 while(objects.size>PHOTO_COUNT||photoBytes>PHOTO_BYTES){
  const nodes=new Map([...objects.keys()].map(k=>[k,[]]));
  for(const n of document.querySelectorAll('[data-photo]'))nodes.get(n.dataset.photo)?.push(n);
  const far=n=>{const r=n.getBoundingClientRect();return r.bottom<-PHOTO_MARGIN||r.top>innerHeight+PHOTO_MARGIN};
  const key=[...nodes.keys()].find(k=>!nodes.get(k).length)??[...nodes.keys()].find(k=>nodes.get(k).every(far));
  if(key===undefined)return;
  release(key);
  for(const n of nodes.get(key)){n.replaceChildren();photoObserver.observe(n)}
 }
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
// 逐张读取。切换视图不取消在途读取，回到原会话时直接接用同一结果，不再发第二次请求。
async function pumpPhotos(){
 if(photoBusy||!session)return;
 photoBusy=true;
 try{
  while(pendingPhotos.size&&session){
   const key=pendingPhotos.values().next().value;pendingPhotos.delete(key);
   if(objects.has(key))continue;
   const job=photoSource(key);
   if(!job)continue;
   const rev=revision,held=vault;reading=job;
   const usable=()=>session&&held===vault&&!job.dropped;
   let blob=null,tag='';
   // 同一会话里大小和类型都相同的图片可能是另一份附件记录。由服务端授权并核对内容后才复用。
   const twins=[...objects.values()].filter(v=>v.tag&&v.bot===job.bot&&v.chat===job.chat&&v.size===job.file.size&&v.mime===job.file.mime).slice(-4);
   try{
    const raw=job.file.size>WHOLE?await pull(job,()=>usable()):await api(job.action,{...job.body,thumb:true,have:twins.map(v=>v.tag)});
    if(!usable())continue;
    const twin=raw.same&&twins.find(v=>v.tag===raw.same);
    if(twin){blob=twin.blob;tag=twin.tag}
    else{
     if(raw.size!==job.file.size)throw Error();
     blob=await mini({blob:raw.slice(0,raw.size,job.file.mime)});tag=raw.tag;
    }
   }catch(e){
    if(!usable())continue;
    const now=photoSource(key);
    // 读取期间换了视图或事项版本，由当前视图按自己的范围重试，不算当前页面失败。
    if(rev!==revision||now&&now.stamp!==job.stamp){if(now)pendingPhotos.add(key);continue}
    if(['access','denied','stale'].includes(e.code)){invalidate(e);return}
   }
   if(!usable())continue;
   const img={name:job.file.name,url:blob?URL.createObjectURL(blob):'',bytes:blob?.size||0,blob,tag,size:job.file.size,mime:job.file.mime,bot:job.bot,chat:job.chat,origin:job.origin};
   objects.set(key,img);photoBytes+=img.bytes;
   for(const node of document.querySelectorAll('[data-photo="'+key+'"]'))attachThumb(node,img);
   trimPhotos();
  }
 }finally{photoBusy=false;reading=null}
}

function paint(scroll=false){
 if(!session||office&&!desk)return;
 if(desk&&screen==='new'){
  const feed=$('feed'),content=pendingStage();feed.hidden=!content;
  if(content!==drawn){drawn=content;feed.innerHTML=content;feed.scrollTop=feed.scrollHeight}
  deskResults();return;
 }
 const feed=$('feed'),c=chat();
 // 其他会话的事项更新不重建当前聊天，也不触发图片再次布局。
 const scope=screen==='tasks'?[bots,listReady]:[c,bot()?.name,bot()?.icon,bot()?.items.filter(i=>i.chat===chatId),savedBots];
 const key=JSON.stringify([screen,tab,botId,chatId,itemId,thread,record,scope]);
 if(!scroll&&key===drawn)return;
 const atEnd=feed.scrollHeight-feed.clientHeight-feed.scrollTop<70;
 const before=feed.scrollTop;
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
  if(focus&&!modal)([...feed.querySelectorAll('button')].find(n=>navKey(n)===focus&&n.offsetHeight)||feed.querySelector('.tabs [aria-pressed=true]'))?.focus({preventScroll:true});
  return;
 }
 else if(!bot())feed.innerHTML=empty(savedBots?'暂未选择助手':'选择在此网页中使用的助手','manage','管理助手');
 else if(screen==='new')feed.innerHTML=pendingStage()||'<div class="new-stage"><div class="brand">'+orca+'</div><h2>想聊些什么？</h2></div>';
 else if(!c)feed.innerHTML=empty('这位助手还没有对话','new','新对话');
 else if(!thread)feed.innerHTML=pendingStage()||empty('正在读取原会话…');
 else return paintChat(feed,c,scroll,atEnd,before);
 const lifted=olderHeight&&thread?feed.scrollHeight-olderHeight:0;if(thread)olderHeight=0;
 feed.scrollTop=lifted>0?before+lifted:scroll||atEnd?feed.scrollHeight:before;
}
// 新对话专用。样式与行为随一份静态脚本切换，旧页面无需刷新或重新登录。
function recipientStyle(){
 if($('recipient-style'))return;
 const s=document.createElement('style');s.id='recipient-style';
 s.textContent=`
 #recipient{min-width:0;max-width:100%;min-height:40px;padding:5px 11px 5px 6px;gap:9px;border:1px solid #dfe5ef;border-radius:13px;background:white;color:#25344b;box-shadow:0 2px 5px #21335608,0 1px 2px #21335605}
 #recipient strong{font-weight:560}
 #recipient>svg{margin-left:2px;color:#6f7e96;stroke-width:1.9}
 #recipient[aria-expanded=true]{border-color:#98baf6;box-shadow:0 0 0 3px #3977ef13}
 #recipient[aria-expanded=true]>svg{transform:rotate(180deg);color:#1c58cb}
 #recipient-list{--sx:env(safe-area-inset-left,0px);--ex:env(safe-area-inset-right,0px);--sy:env(safe-area-inset-top,0px);--ey:env(safe-area-inset-bottom,0px);
  position:fixed;z-index:5;width:max-content;min-width:min(232px,var(--room-x));max-width:min(356px,var(--room-x));max-height:min(356px,var(--room-y));overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#ced9ea transparent;
  padding:6px;outline:none;border:1px solid #e0e6ef;border-radius:17px;background:white;box-shadow:0 12px 36px #192f5417,0 3px 10px #192f540b,0 1px 3px #192f5407}
 #recipient-list [role=option]{display:flex;align-items:center;gap:10px;padding:7px 11px 7px 9px;min-height:44px;background:white;color:#303e54;font-size:14px;font-weight:500;line-height:1.45;border-radius:11px;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none}
 #recipient-list [role=option]+[role=option]{margin-top:2px}
 #recipient-list .recipient-name{min-width:0;flex:1;overflow-wrap:anywhere}
 #recipient-list [aria-selected=true]{color:#1c58cb;background:#eaf2ff;font-weight:600}
 #recipient-list [aria-selected=true]>svg{color:#2463ee}
 #recipient-list [aria-disabled=true]{cursor:default;opacity:.58}
 #recipient-list[data-keys] .active{box-shadow:inset 0 0 0 2px #568af0}
 @media(hover:hover){
  #recipient[aria-expanded=false]:not(:disabled):hover{background:#f7f9fc;border-color:#c3d2e8}
  #recipient-list [aria-selected=false]:not([aria-disabled]):hover{background:#f4f7fb;color:#192b48}
  #recipient-list [aria-selected=true]:not([aria-disabled]):hover{background:#dfebff}
 }
 @media(max-width:760px),(pointer:coarse){
  #recipient{min-height:44px;padding-inline:7px 12px}
  #recipient strong,#recipient-list [role=option]{font-size:15px}
  #recipient-list{min-width:min(248px,var(--room-x))}
  #recipient-list [role=option]{min-height:48px}
 }
 @media(forced-colors:active){#recipient-list[data-keys] .active{outline:2px solid Highlight;outline-offset:-2px}}
 @media(prefers-reduced-motion:reduce){#recipient{transition:none}}`;
 document.head.append(s);
}
function recipient(){
 recipientStyle();
 const b=bot();
 return `<div class="recipient"><button type="button" id="recipient" aria-label="选择新对话的助手，当前为${esc(b.name)}" aria-haspopup="listbox" aria-expanded="false" aria-controls="recipient-list" ${post?'disabled':''}>
 ${avatar(b)}<strong class="ellipsis" dir="auto">${esc(b.name)}</strong>${icon('down',16)}</button>
 <div id="recipient-list" role="listbox" tabindex="-1" aria-label="新对话助手" hidden></div></div>`;
}
// 快照可能只改了其他助手或名称。关闭旧列表，不重建编辑器或覆盖正在输入的草稿。
const recipientState=()=>JSON.stringify(bots.map(b=>[b.key,b.name,b.icon,!!b.paused]));
function refreshRecipient(hadFocus){
 const button=$('recipient'),b=bot();
 if(!button||!b)return;
 button.parentElement.outerHTML=recipient();
 const input=$('input');
 if(input){input.placeholder='给'+b.name+'发消息…';input.setAttribute('aria-label','给'+b.name+'发消息')}
 if(hadFocus)$('recipient').focus({preventScroll:true});
}
function closeRecipient(focus=false){
 const list=$('recipient-list'),button=$('recipient');
 if(!list||list.hidden)return;
 list.hidden=true;list.removeAttribute('aria-activedescendant');list.replaceChildren();
 button.setAttribute('aria-expanded','false');
 if(focus)button.focus({preventScroll:true});
}
function revealRecipient(list,row){
 if(!row)return;
 const top=row.offsetTop-6,bottom=row.offsetTop+row.offsetHeight+6;
 if(top<list.scrollTop||bottom-top>list.clientHeight)list.scrollTop=top;
 else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight;
}
function positionRecipients(){
 const list=$('recipient-list');
 if(!list||list.hidden)return;
 const box=$('recipient').getBoundingClientRect(),vv=window.visualViewport;
 const x=vv?.offsetLeft||0,y=vv?.offsetTop||0,css=getComputedStyle(list);
 const inset=k=>12+(parseFloat(css.getPropertyValue('--'+k))||0);
 const left=x+inset('sx'),right=x+(vv?.width||innerWidth)-inset('ex'),top=y+inset('sy');
 const input=$('dock').querySelector('.composer')?.getBoundingClientRect();
 // On a very short screen the office picker moves into the header.
 // Its menu may cover the text, but must not run underneath the keyboard.
 const edgeOfEditor=desk&&box.top-top<64?$('send')?.getBoundingClientRect().top:input?.top;
 const bottom=Math.min(y+(vv?.height||innerHeight)-inset('ey'),edgeOfEditor?edgeOfEditor-8:Infinity);
 const above=Math.min(bottom,box.top-8)-top,below=bottom-box.bottom-8;
 const down=above<72&&below>above;
 // 极短视口可覆盖开关自身，输入框始终留在浮层之外。
 const edge=down?box.bottom+8:above<64?bottom:top+above;
 const head=$('bar').getBoundingClientRect().bottom+8;
 const limit=edge-head>=64?Math.max(top,head):top;
 list.style.setProperty('--room-x',Math.max(0,right-left)+'px');
 list.style.setProperty('--room-y',Math.max(0,down?bottom-edge:edge-limit)+'px');
 list.style.left=Math.max(left,Math.min(box.left,right-list.offsetWidth))+'px';
 list.style.top=(down?edge:Math.max(top,edge-list.offsetHeight))+'px';
 revealRecipient(list,list.querySelector('.active'));
}
function markRecipient(list,row,keyboard){
 list.toggleAttribute('data-keys',keyboard);
 list.querySelector('.active')?.classList.remove('active');
 if(!row){list.removeAttribute('aria-activedescendant');return}
 row.classList.add('active');list.setAttribute('aria-activedescendant',row.id);
 revealRecipient(list,row);
}
function openRecipient(keyboard){
 const list=$('recipient-list');
 if(!list||post||screen!=='new'||!online||!session||modal)return;
 list.innerHTML=bots.map((b,i)=>`<div role="option" id="recipient-row-${i}" data-key="${esc(b.key)}" aria-selected="${b.key===botId}" ${b.paused?'aria-disabled="true"':''}>
 ${avatar(b)}<span class="recipient-name" dir="auto">${esc(desk?deskName(b):b.name)}${b.paused?'（暂停）':''}</span>${b.key===botId?icon('check',18):''}</div>`).join('');
 $('recipient').setAttribute('aria-expanded','true');list.hidden=false;
 positionRecipients();
 markRecipient(list,list.querySelector('[aria-selected=true]:not([aria-disabled])')||list.querySelector('[role=option]:not([aria-disabled])')||list.firstElementChild,keyboard);
 list.focus({preventScroll:true});
}
function chooseRecipient(row){
 const list=$('recipient-list');
 if(!row||!list||list.hidden||!list.contains(row)||post||!online||!session||modal||screen!=='new')return;
 const b=bots.find(x=>x.key===row.dataset.key&&!x.paused);
 if(!b){list.focus({preventScroll:true});return}
 if(b.key===botId)return closeRecipient(true);
 startDraft(b,true);
}
$('dock').addEventListener('click',e=>{
 if(e.target.closest('#recipient'))return $('recipient-list').hidden?openRecipient(e.detail===0):closeRecipient(true);
 const row=e.target.closest('#recipient-list [role=option]');
 if(row)chooseRecipient(row);
});
function outsideRecipient(e){
 if(screen==='new'&&!e.target.closest?.('#recipient,#recipient-list'))closeRecipient();
}
document.addEventListener('pointerdown',outsideRecipient,true);
document.addEventListener('focusin',outsideRecipient);
document.addEventListener('click',outsideRecipient,true);
function recipientKey(e){
 if(!e.target.closest?.('#recipient,#recipient-list'))return false;
 const list=$('recipient-list'),key=e.key;
 if(key==='Tab'){closeRecipient(true);return true}
 if(!['ArrowUp','ArrowDown','Home','End','Enter',' ','Escape'].includes(key))return false;
 e.preventDefault();
 if(key==='Escape'){closeRecipient(true);return true}
 const confirm=key==='Enter'||key===' ';
 if(confirm&&e.repeat)return true;
 if(list.hidden){openRecipient(true);if(key!=='Home'&&key!=='End')return true}
 const current=list.querySelector('.active');
 if(confirm){chooseRecipient(current);return true}
 const rows=[...list.querySelectorAll('[role=option]:not([aria-disabled])')],last=rows.length-1;
 const next=key==='Home'?0:key==='End'?last:rows.indexOf(current)+(key==='ArrowDown'?1:-1);
 markRecipient(list,rows[Math.max(0,Math.min(last,next))],true);
 return true;
}
new ResizeObserver(positionRecipients).observe($('dock'));
function compose(){
 if(!online||office&&!desk)return;
 const d=$('dock'),b=bot(),c=chat(),fresh=screen==='new';
 editorSize.disconnect();
 d.hidden=!b||!fresh&&(screen!=='chat'||!c);
 if(d.hidden){d.innerHTML='';return}
 if(c?.closed||b.paused){d.innerHTML=`${fresh?recipient():''}<p class="limits">${c?.closed?'此对话已关闭，可查看记录或新建对话。':'助手已暂停，当前接口不支持恢复助手。'}</p>`;return}
 const m=draft();
 d.innerHTML=(fresh?recipient():'')+`<div class="composer"><div id="attachments" role="region" aria-label="附件与引用"></div><small id="up-note" role="status" hidden></small>
 <textarea aria-label="给${esc(b.name)}发消息" rows="1" placeholder="给${esc(b.name)}发消息…" id="input" maxlength="18000">${esc(m.text)}</textarea>
 <div class="tools">
 <button class="paperclip plus" data-cmd="files" title="添加文件，也可以粘贴或拖放" aria-label="添加附件">${icon('plus',21)}</button><span id="tune"></span>
 <button id="send" class="ic" data-cmd="send" aria-label="发送" title="发送">${icon('up',21)}</button></div></div>`;
 const t=$('input');t.autocomplete='off';
 // Textarea innerHTML drops the first newline. Always restore the exact draft.
 if(t.value!==m.text)t.value=m.text;
 if(m.afterFile!=null)t.setSelectionRange(m.afterFile,m.afterFile);
 editorSize.observe(t);chips();fitInput();showTune();loadTune();
}
// 调整可编辑区时只滚动 textarea 内部，不移动文档、不重设选区或打断中文合成。
let caretFrame=0;
function followCaret(t){
 if(t!==document.activeElement)return;
 cancelAnimationFrame(caretFrame);
 caretFrame=requestAnimationFrame(()=>{
  if(!t.isConnected||t!==document.activeElement||!t.clientHeight||t.scrollHeight<=t.clientHeight)return;
  const end=t.selectionDirection==='backward'?t.selectionStart:t.selectionEnd;
  if(end===t.value.length){t.scrollTop=t.scrollHeight;return}
  if(!end){t.scrollTop=0;return}
  // 中间编辑时用同宽的只读测量框定位光标行。测量完立即移除，不改实际输入。
  const css=getComputedStyle(t),line=parseFloat(css.lineHeight),probe=document.createElement('textarea');
  probe.readOnly=true;probe.tabIndex=-1;probe.setAttribute('aria-hidden','true');
  probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;height:0;min-height:0;max-height:none;overflow:hidden;border:0;padding:0';
  for(const key of ['fontFamily','fontSize','fontStyle','fontWeight','lineHeight','letterSpacing','whiteSpace','wordBreak','overflowWrap','tabSize','direction'])probe.style[key]=css[key];
  probe.style.width=(t.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight))+'px';
  probe.value=t.value.slice(0,end);
  document.body.append(probe);
  const bottom=probe.scrollHeight+parseFloat(css.paddingTop);probe.remove();
  const top=bottom-line;
  if(top<t.scrollTop)t.scrollTop=Math.max(0,top-2);
  else if(bottom>t.scrollTop+t.clientHeight)t.scrollTop=bottom-t.clientHeight+2;
 });
}
function fitInput(){
 const t=$('input');if(!t||!t.clientWidth)return;
 const scroll=t.scrollTop;
 t.style.height='auto';t.style.height=t.scrollHeight+'px';
 t._fitWidth=t.clientWidth;t.scrollTop=scroll;followCaret(t);
}
const editorSize=new ResizeObserver(([entry])=>{
 const t=entry?.target;
 if(!t||t!==$('input')||!t.clientWidth)return;
 if(t._fitWidth!==t.clientWidth)fitInput();else followCaret(t);
});
// 在末尾阅读时保持末条可见；向上翻阅时让历史区保留自己的滚动位置。
let followHistory=true;
$('feed').addEventListener('scroll',()=>{
 const f=$('feed');followHistory=f.scrollHeight-f.clientHeight-f.scrollTop<=3;
},{passive:true});
new ResizeObserver(()=>{
 const f=$('feed');
 if(followHistory&&f.clientHeight&&screen==='chat'&&$('input'))f.scrollTop=f.scrollHeight;
}).observe($('feed'));
function dropDraft(m){
 if(m)for(const f of m.files){
  const src=previews.get(f);
  if(!src)continue;
  URL.revokeObjectURL(src);previews.delete(f);
 }
}
const UP_COUNT=20,UP_CHUNK=1024*1024,UP_FILE=1024*UP_CHUNK,UP_TOTAL=2*UP_FILE;
const rasterType=new WeakMap(),uploadState=new WeakMap(),fileOrder=new WeakMap();
const upRef=(n,name)=>{
 const ext=name.match(/\.[\p{L}\p{N}_+-]{1,48}$/u);
 return '[文件'+n+(ext&&ext.index>0?ext[0]:'')+']';
};
// The card is only a shortcut for typing the label already used by the
// upload protocol. Never create a second File or edit the message history.
const referenceCards=new WeakMap(),compositions=new WeakMap();
// Only a File admitted by addFiles owns an automatic span. Text entered by
// hand, even an identical label, never creates one. Everything is page-local.
const waitingPoints=new WeakMap(),beforeEdits=new WeakMap();
function fileTarget(auto=false,chooser=false){
 const owner=draft(),key=draftKey(),chat=screen==='chat',t=$('input');
 if(!auto)return {owner,key,chat};
 const point={at:t.selectionDirection==='backward'?t.selectionStart:t.selectionEnd,chooser};
 // The commit may finish before a slow file read, or vice versa.
 if(compositions.has(t))point.commit=committed(t).then(()=>{
  if(t===$('input')&&drafts.get(draftKey())===owner)point.at=t.selectionEnd;
 });
 if(!waitingPoints.has(owner))waitingPoints.set(owner,new Set());
 waitingPoints.get(owner).add(point);
 return {owner,key,chat,point};
}
function releasePoint(target){
 if(target?.point)waitingPoints.get(target.owner)?.delete(target.point);
}
// Translate all outstanding cursors and spans through one UTF-16 edit.
// At a shared insertion point later pastes follow earlier ones, while text
// subsequently typed by the user stays after the requested attachment.
function moveReferences(m,a,b,added,automatic=false){
 const delta=added-(b-a);
 for(const p of waitingPoints.get(m)||[]){
  if(p.at>b||p.at===b&&(automatic||a!==b))p.at+=delta;
  else if(p.at>a)p.at=a+added;
  if(!automatic)p.edited=true;
 }
 if(m.autoRefs?.length)m.autoRefs=m.autoRefs.flatMap(r=>
  r.at+r.label.length<=a?[r]:r.at>=b?[{...r,at:r.at+delta}]:[]);
 delete m.afterFile;
}
function rememberEdit(t){
 beforeEdits.set(t,{a:t.selectionStart,b:t.selectionEnd});
}
document.addEventListener('beforeinput',e=>{
 if(e.target===$('input'))rememberEdit(e.target);
});
function editedReferences(m,t){
 const old=m.text,next=t.value,range=beforeEdits.get(t);
 beforeEdits.delete(t);delete m.afterFile;
 if(!m.autoRefs?.length&&!waitingPoints.get(m)?.size)return;
 const delta=next.length-old.length;
 const matches=(a,b)=>a>=0&&b>=a&&b<=old.length&&b+delta>=a&&
   old.slice(0,a)===next.slice(0,a)&&old.slice(b)===next.slice(b+delta);
 // Prefer the actual edit range over a prefix search: repeated equal labels
 // on either side of a selection are indistinguishable by value alone.
 if(range&&matches(range.a,range.b))moveReferences(m,range.a,range.b,range.b-range.a+delta);
 else if(range&&delta<0&&matches(t.selectionStart,t.selectionStart-delta))
  moveReferences(m,t.selectionStart,t.selectionStart-delta,0);
 else{
  // Unobservable replacement (undo, autofill, script). Keep all prose. Never
  // guess ownership by looking for a matching filename in the new text.
  m.autoRefs=[];
  for(const p of waitingPoints.get(m)||[]){p.at=t.selectionEnd;p.edited=true}
 }
}
// The native picker or a slow header read may outlive this editor. Wait for
// the committed IME text, without holding a draft hostage if it unmounts.
function committed(t){
 return new Promise(resolve=>{
  const observer=new MutationObserver(()=>{if(!t.isConnected)finish()});
  function finish(){
   observer.disconnect();t.removeEventListener('compositionend',finish);
   t.removeEventListener('blur',finish);setTimeout(resolve,0);
  }
  observer.observe($('dock'),{childList:true,subtree:true});
  t.addEventListener('compositionend',finish);
  t.addEventListener('blur',finish);
 });
}
function fileEdit(m,a,b,text,point){
 const t=online&&drafts.get(draftKey())===m?$('input'):null;
 const cursor=a+text.length,change=text.length-(b-a);
 const shift=n=>n<a?n:n>b?n+change:cursor;
 moveReferences(m,a,b,text.length,true);
 m.text=m.text.slice(0,a)+text+m.text.slice(b);
 m.nonce=null;
 if(!t){m.afterFile=cursor;return}
 const current=document.activeElement;
 const move=point&&!point.edited&&(point.chooser||
  t.selectionStart===a||t.selectionEnd===a||current!==t);
 const start=move?cursor:shift(t.selectionStart),end=move?cursor:shift(t.selectionEnd),dir=t.selectionDirection;
 if(point&&current!==t&&!modal&&!parked&&!document.hidden&&
    (current===document.body||current?.matches('.paperclip.plus,#filepick')))t.focus({preventScroll:true});
 t.setRangeText(text,a,b,'preserve');
 t.setSelectionRange(start,end,dir);
 m.afterFile=end;
 fitInput();
}
function removeAutoReference(m,f){
 const mark=m.autoRefs?.find(r=>r.file===f);
 if(!mark)return;
 m.autoRefs=m.autoRefs.filter(r=>r!==mark);
 const {at,label}=mark;
 if(!compositions.has($('input'))&&m.text.slice(at,at+label.length)===label)
  fileEdit(m,at,at+label.length,'');
}

function insertReference(t,m,f){
 if(!t?.isConnected||t!==$('input')||!session||!online||modal||post||t.readOnly||
    drafts.get(draftKey())!==m||!m?.files.includes(f))return;
 const pending=compositions.get(t);
 if(pending){pending.push(f);return}
 const label=upRef(fileOrder.get(f),f.name),a=t.selectionStart,b=t.selectionEnd;
 if(t.value.length-(b-a)+label.length>t.maxLength)return notify('剩余字数不足，未插入引用。');
 // Pointer activation while typing must never refocus or recreate this editor.
 if(document.activeElement!==t)t.focus({preventScroll:true});
 rememberEdit(t);
 t.setRangeText(label,a,b,'end');
 t.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:label}));
}
const dock=$('dock');
dock.addEventListener('compositionstart',e=>{
 if(e.target.id==='input'&&!compositions.has(e.target))compositions.set(e.target,[]);
});
dock.addEventListener('compositionend',e=>{
 const t=e.target,q=compositions.get(t);
 if(!q)return;
 compositions.delete(t);
 if(!q.length)return;
 // Some IMEs write their final text after compositionend. Wait for that
 // input, then use the committed caret, never the highlighted candidate.
 const m=drafts.get(draftKey());
 setTimeout(()=>{if(document.activeElement===t)for(const f of q)insertReference(t,m,f)},0);
});
// Pointerup handles a tap once. Only non-pointer activation (keyboard or
// accessibility) uses click. Leave touchstart and movement to native scrolling.
let refPress=null;
const refButton=e=>e.target.closest?.('#attachments .up-ref');
document.addEventListener('pointerdown',e=>{
 const button=refButton(e);
 refPress=null;
 if(!button||!e.isPrimary||e.button!==0)return;
 e.preventDefault();
 refPress={button,id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,left:$('attachments').scrollLeft};
},true);
function moved(e,p){
 return !p.button.isConnected||Math.hypot(e.clientX-p.x,e.clientY-p.y)>9||
  Math.abs($('attachments').scrollLeft-p.left)>2;
}
document.addEventListener('pointermove',e=>{
 if(refPress?.id===e.pointerId&&moved(e,refPress))refPress=null;
},{passive:true});
document.addEventListener('pointercancel',()=>{refPress=null});
window.addEventListener('blur',()=>{refPress=null});
dock.addEventListener('contextmenu',e=>{
 if(refButton(e)){refPress=null;e.preventDefault()}
});
document.addEventListener('pointerup',e=>{
 const p=refPress;refPress=null;
 if(!p||p.id!==e.pointerId||e.timeStamp-p.at>=500||moved(e,p)||
    !p.button.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
 insertReference($('input'),drafts.get(draftKey()),referenceCards.get(p.button));
});
dock.addEventListener('mousedown',e=>{
 if(e.target.closest('#attachments')&&document.activeElement===$('input'))e.preventDefault();
});
dock.addEventListener('touchend',e=>{
 if(window.PointerEvent&&refButton(e)&&e.cancelable)e.preventDefault();
},{passive:false});
dock.addEventListener('click',e=>{
 const button=refButton(e);
 if(!button)return;
 e.preventDefault();e.stopPropagation();
 if(!window.PointerEvent||(!e.detail&&!e.pointerType))
  insertReference($('input'),drafts.get(draftKey()),referenceCards.get(button));
});
function upNote(m,text,failed=false){
 m.upText=text;m.upFailed=failed;
 if(sending?.m===m&&sending.phase==='sending'&&!failed){
  sending.label=text;
  if(here(sending)){
   const label=$('feed').querySelector('[data-op="'+CSS.escape(sending.id)+'"] span');
   if(label)label.textContent=text;else showOutgoing(sending);
  }
 }
 const node=$('up-note');
 if(!node||drafts.get(draftKey())!==m)return;
 const summary=text===m.files.length+' 件 · 点击附件插入编号';
 node.textContent=summary&&small.matches&&m.files.length+Number(!!m.quote)>1?
  m.files.length+' 件 · 左右滑动查看 · 轻点引用':text;
 node.classList.toggle('up-error',failed);node.hidden=!text;
 node.toggleAttribute('data-summary',summary);
}
function chips(){
 if(!$('attachments'))return;
 closeSlash();
 const m=draft(),files=m.files;
 const strip=$('attachments'),prior=strip.querySelectorAll('.chip').length;
 const newQuote=m.quote&&!strip.querySelector('.quote-strip'),left=strip.scrollLeft;
 strip.innerHTML=renderQuote()+files.map((f,i)=>{
  let url=previews.get(f);
  if(!url&&rasterType.has(f)){
   url=URL.createObjectURL(f.slice(0,f.size,rasterType.get(f)));previews.set(f,url);
  }
  const label=esc(upRef(fileOrder.get(f),f.name));
  return `<span class="chip" title="${esc(f.name)} · ${weight(f.size)}"><button type="button" class="up-ref" aria-label="插入引用${label} ${esc(f.name)}">${url?`<img draggable="false" alt="" src="${url}">`:icon('paper',19)}<span class="up-name"><bdi class="ellipsis">${esc(f.name)}</bdi><small class="ellipsis">${label} · ${weight(f.size)}</small></span></button><button aria-label="移除${esc(f.name)} ${label}" class="ic" data-cmd="remove" data-id="${i}">${icon('close',15)}</button></span>`;
 }).join('');
 strip.querySelectorAll('.up-ref').forEach((button,i)=>referenceCards.set(button,files[i]));
 if(strip.scrollWidth>strip.clientWidth)strip.scrollLeft=newQuote?0:files.length>prior?strip.scrollWidth:left;
 if(!m.upText&&files.length)upNote(m,files.length+' 件 · 点击附件插入编号');
 else upNote(m,m.upText||'',!!m.upFailed);
 updateSend();followCaret($('input'));
}
function updateSend(){
 for(const button of $('feed').querySelectorAll('[data-cmd=retrySend]'))button.disabled=post||!online||weak;
 if(!$('send'))return;
 const m=draft();
 $('send').disabled=post||!online||weak||!!m.checking||!!m.loading||!!m.verifyQuote||(!m.text.trim()&&!m.files.length&&!m.quote);
 $('input').readOnly=false;
 $('send').toggleAttribute('data-paused',weak);
 $('send').setAttribute('aria-disabled',String($('send').disabled));
 const intent=weak?'网络暂不可用，已暂停发送':post?'发送中':screen==='chat'&&thread?.busy?'发送给当前轮，按 Orca 能力插话或排队':'发送';
 $('send').title=intent;$('send').setAttribute('aria-label',intent);
 if($('recipient'))$('recipient').disabled=post;
 document.querySelector('[data-cmd=files]').disabled=post;
}
// Inspect only the first bytes for an optional local raster preview. MIME is
// unreliable for Finder, clipboard, office, Adobe and unknown files.
function rasterHint(f,head){
 if(!f.size||f.size>8*UP_CHUNK)return;
 const b=new Uint8Array(head),h=String.fromCharCode(...b);
 const type=h.startsWith('\x89PNG\r\n\x1a\n')&&b.length>=24&&new DataView(head).getUint32(16)*new DataView(head).getUint32(20)<=48000000?'image/png':
  h.startsWith('\xff\xd8\xff')?'image/jpeg':/^GIF8[79]a/.test(h)?'image/gif':
  h.startsWith('RIFF')&&h.slice(8,12)==='WEBP'?'image/webp':'';
 if(type)rasterType.set(f,type);
}
async function addFiles(list,target=fileTarget()){
 const {owner:m,key,point}=target;
 const owned=()=>session&&drafts.get(key)===m;
 if(!owned()||!online||post||!list.length){
  releasePoint(target);
  if(!list.length)notify('浏览器未提供文件内容，请用附件按钮选择普通文件。');
  return;
 }
 m.loading=(m.loading||0)+1;updateSend();
 const work=async()=>{
  const errors=[];
  for(let f of list){
   if(!owned())return;
   const name=f?.name||'未命名文件',err=t=>errors.push('「'+(/[\0/\\]/.test(name)?'文件':name)+'」'+t);
   if(!(f instanceof File)||!f.name||!Number.isSafeInteger(f.size)){err('没有取得文件内容，请重新选择。');continue}
   if(/[\0/\\]/.test(f.name)||['.','..'].includes(f.name)||new TextEncoder().encode(f.name).length>1024){err('文件名无效或过长，请重命名。');continue}
   if(f.size>UP_FILE){err('超过单件 1 GiB 限制。');continue}
   const fits=()=>{
    if(m.files.length+Number(!!m.quote?.file)>=UP_COUNT){err('一次最多 20 件，含引用。');return false}
    if(m.files.reduce((n,x)=>n+x.size,f.size+(m.quote?.size||0))>UP_TOTAL){err('本条消息附件合计会超过 2 GiB。');return false}
    return true;
   };
   if(!fits())continue;
   try{
    const head=await f.slice(0,32).arrayBuffer();
    if(head.byteLength!==Math.min(32,f.size))throw Error();
    if(!owned())return;
    if(point?.commit)await point.commit;
    const editor=point&&key===draftKey()&&$('input');
    if(editor&&document.activeElement===editor&&compositions.has(editor))await committed(editor);
    if(!owned())return;
    // The user could add a quote while the browser reads the header.
    if(!fits())continue;
    if(fileOrder.has(f))f=new File([f],f.name,{type:f.type,lastModified:f.lastModified});
    rasterHint(f,head);
    // Removing an earlier chip must not silently change a number in typed text.
    if(m.lastNumber>=999999){err('此草稿附件编号已用完。');continue}
   }catch{err('读不到文件内容，请检查权限或先下载到本地。');continue}
   const number=(m.lastNumber||0)+1,label=upRef(number,f.name);
   if(point&&m.text.length+label.length>18000){err('正文剩余字数不足，未添加，请缩短正文后重选。');continue}
   m.lastNumber=number;
   if(target.chat)delete m.failedId;
   fileOrder.set(f,number);m.files.push(f);m.nonce=null;
   if(point){
    const at=Math.min(m.text.length,point.at);
    fileEdit(m,at,at,label,point);
    (m.autoRefs??=[]).push({file:f,at,label});
    delete point.commit;
   }
  }
  upNote(m,errors.length?errors.slice(0,2).join(' ')+(errors.length>2?' 另有 '+(errors.length-2)+' 件未添加。':''):'',!!errors.length);
 };
 const done=(m.adding||Promise.resolve()).then(work);m.adding=done.catch(()=>{});
 try{await done}finally{releasePoint(target);m.loading--;if(owned()&&key===draftKey())chips()}
}
function transferFiles(d){
 const files=Array.from(d.files||[]),items=Array.from(d.items||[]).filter(v=>v.kind==='file');
 if(!items.length)return files;
 // A missing clipboard item may have been omitted from FileList. Using
 // files[i] in a shorter list can add its neighbour twice.
 const direct=items.map((a,i)=>{
  try{
   if(a.webkitGetAsEntry?.()?.isDirectory)return null;
   return a.getAsFile?.()||(items.length===files.length?files[i]:null);
  }catch{return null}
 });
 return files.length>direct.length?files:direct;
}
function acceptedText(t){
 if(/^(\s*(?:file:\/\/|\/(?:Users|Volumes|private|tmp|home)\/|[a-z]:\\))/i.test(t))return false;
 return true;
}
function insertText(x,t){rememberEdit(x);const a=x.selectionStart,b=x.selectionEnd;x.setRangeText(t.slice(0,18000-x.value.length+b-a),a,b,'end');x.dispatchEvent(new Event('input',{bubbles:true}))}
document.addEventListener('paste',e=>{
 if(!session||modal||e.target!==$('input'))return;
 if(!e.clipboardData)return notify('浏览器未提供剪贴板内容，请用附件按钮选择。');
 const d=e.clipboardData,files=transferFiles(d),text=d.getData('text/plain');
 const hinted=Array.from(d.types||[]).some(v=>/files|file-url|nsfilenames|file-list|image\//i.test(v))||[...d.items||[]].some(a=>a.kind==='file')||/^file:\/\//i.test(text)||!!d.getData('text/uri-list').match(/^file:/im);
 if(!files.length&&!hinted&&acceptedText(text))return;
 e.preventDefault();
 if(!files.length)return notify('浏览器未提供文件内容，请用附件按钮选择或拖入。');
 if(post)return notify('正在发送，附件未添加，请待发送结束后再粘贴。');
 // Finder and file managers may also put local paths in text/plain.
 const local=/(?:(?:file|content|ph|smb|afp):\/\/|\/(?:Users|Volumes|private|tmp|home|storage|var|sdcard)\/|[a-z]:\\|\\\\|(?:^|[\s"'(])(?:\/|[a-z]:\/))/im;
 const names=new Set(files.map(x=>x?.name));
 const justNames=text.trim().split(/\r?\n/).every(line=>names.has(line.trim()));
 if(text&&!local.test(text)&&!justNames&&!compositions.has(e.target))insertText(e.target,text);
 addFiles(files,fileTarget(true));
});
document.addEventListener('dragover',e=>{
 if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
 e.preventDefault();if(session&&(!office||desk)&&!post&&$('input')&&!modal)$('dock').classList.add('dragging');
});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('dock').classList.remove('dragging')});
document.addEventListener('drop',e=>{
 $('dock').classList.remove('dragging');
 if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return;
 e.preventDefault();
 if(!session||office&&!desk||post||!$('input')||modal)return;
 const files=transferFiles(e.dataTransfer);
 if(files.length){$('input').focus();addFiles(files)}else notify('请从附件按钮选择文件。');
});


function shell(){
 if(!session||!online)return;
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
 if(modal?.end&&!parents.some(p=>p.modal===modal))modal.end();
 if(modal?.type==='gallery')for(const p of modal.pics)if(p.url){URL.revokeObjectURL(p.url);p.url=''}
}
function closeModal(back=false){
 if(modal?.type==='directory')for(const a of $('modal').getAnimations?.()||[])a.cancel();
 const panel=inspection(),d=$('modal'),opener=modal?.reply&&panel?.opener;clearLarge();
 if(back&&parents.length){
  const prev=parents.pop();modal=prev.modal;d.className=prev.cls;d.replaceChildren(...prev.nodes);
  const body=d.querySelector('.inside');if(body)body.scrollTop=prev.scroll;
  hydrate();(prev.active?.isConnected?prev.active:d.querySelector('.modal-head button'))?.focus({preventScroll:true});return;
 }
 const editor=modal?.reply&&(modal.editor||parents.find(p=>p.modal.editor)?.modal.editor);
 for(const p of parents)p.modal.end?.();
 parents.length=0;
 if(d.open)d.close();d.replaceChildren();modal=null;
 if(session&&online&&editor&&editor.node===$('input')&&editor.node.isConnected){
  editor.node.focus({preventScroll:true});editor.node.setSelectionRange(editor.start,editor.end,editor.direction);
 }
 if(panel?.office&&office&&session&&online){
  if(desk&&panel.opener?.isConnected&&panel.opener.closest('#deskWork'))panel.opener.focus({preventScroll:true});
  else office.instance?.focusItem(panel.opener,panel.ctx.item);
 }else if(opener&&session&&online&&screen==='tasks'){
  const row=opener.isConnected?opener:[...$('feed').querySelectorAll('[data-cmd=inspect]')].find(el=>navKey(el)===navKey(opener));
  row?.focus({preventScroll:true});
 }
 if(session)hydrate();
}
function openModal(type,title,body,foot=''){
 if(!session||!online)return;
 if(cardForm()?.preparing)cardForm().interrupted=true;
 const d=$('modal');
 if(type!==modal?.type&&['preview','url','decision'].includes(type))keepParent();
 const desk=type==='decision'&&modal?.inspection?.office?modal.inspection:null;
 clearLarge();modal={type};if(desk)modal.inspection=desk;d.className='modal-'+type;
 const input=$('input');
 if(!d.open&&input&&document.activeElement===input&&['decision','details'].includes(type)){
  modal.editor={node:input,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection};
 }
 d.innerHTML=`<div class="modal-head"><h2 class="ellipsis" id="modalTitle">${esc(title)}</h2>${ic('close','close','关闭','',21)}</div><div class="inside" tabindex="0">${body}</div>${foot?`<div class="modal-foot">${foot}</div>`:''}`;
 if(!d.open)d.showModal();else d.querySelector('.modal-head button')?.focus({preventScroll:true});
}

async function manage(){
 pop='';rail();
 const old=gen,d=await api('catalog');
 if(old!==gen)return;
 const list=d.bots.map(b=>`<label>${avatar(b)}<span>${esc(b.name)}</span><input type="checkbox" name="enabled" value="${b.key}" ${b.allowed?'checked':''}></label>`).join('');
 openModal('manage','管理助手',`<p class="sub">选择可在网页访问的助手。${loopback?'本机':'外网'}单独记住你的选择，下次本人登录后自动恢复。</p>
 ${d.notice?`<p class="draft-reason">${esc(d.notice)}</p>`:''}
 <div class="botlist">${list||'未找到可用的本机助手。'}</div>
 <small class="hint">取消勾选并保存后，对应的对话、附件和待办将不再可见。新助手需单独勾选。</small>`,
 btn('unselect','清空选择','text-action')+btn('close','取消')+btn('apply','保存设置','primary'));
}
async function save(){
 switching=null;restoreEditor=false;
 if(modal?.type!=='manage'||modal.saving)return;
 const form=modal;form.saving=true;
 const keys=Array.from($('modal').querySelectorAll('input:checked'),el=>el.value);
 for(const el of $('modal').querySelectorAll('input,button'))el.disabled=true;
 const old=++revision;
 // 隐藏动作一开始即卸载所有旧内容，即使刷新失败也不保留旧页面。
 weekly.clear();clearFiles();bots=[];railHTML={};listReady='loading';savedScroll={};thread=record=null;drawn='';$('feed').replaceChildren();$('rail').replaceChildren();$('dock').replaceChildren();$('bar').replaceChildren();
 let s;
 try{s=await api('grantBots',{keys,save:true})}
 catch(e){if(session&&old===revision)conceal(e.code==='preferences');throw e}
 if(old!==revision||!session)return;
 closeModal();clearFiles();decisions.clear();replyJobs.clear();foldedTasks.clear();
 const remain=new Set(s.bots.flatMap(b=>['new-'+b.key,'desk-new-'+b.key,...b.chats.map(c=>c.key)]));
 for(const k of drafts.keys())if(!remain.has(k)){dropDraft(drafts.get(k));drafts.delete(k)}else if(drafts.get(k).quote?.file)drafts.get(k).quote=null;
 drawer=false;record=thread=null;drawn='';adopt(s);shell();await sync(false,true);if(session&&online)notify('已保存，下次本人登录自动恢复。');
}
const upHash=async data=>new Uint8Array(await crypto.subtle.digest('SHA-256',data));
const upHex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
function upBase64(bytes){
 if(typeof bytes.toBase64==='function')return bytes.toBase64();
 let text='';
 for(let n=0;n<bytes.length;n+=24576)text+=String.fromCharCode(...bytes.subarray(n,n+24576));
 return btoa(text);
}
const upError=message=>Object.assign(Error(message),{code:'upload',seen:true});
async function uploadFiles(m,data,live,runtimeKey){
 const refs=[],key=JSON.stringify([data.epoch,data.bot,data.chat,runtimeKey]);
 // Presentation order never determines the protocol number.
 const ordered=[...m.files].sort((a,b)=>fileOrder.get(a)-fileOrder.get(b));
 for(const [i,f]of ordered.entries()){
  const title='第 '+(i+1)+'/'+m.files.length+' 件「'+f.name+'」';
  let job=uploadState.get(f);
  if(!job||job.key!==key){
   job={key,upload:id(),hashes:new Uint8Array(32*Math.ceil(f.size/UP_CHUNK)),known:0};uploadState.set(f,job);
  }
  const step=async(action,fields)=>{
   for(let n=0;;n++){
    if(!live())throw upError('附件已暂停。');
    try{return await api(action,{...data,upload:job.upload,...fields})}
    catch(e){
     if(!live())throw e;
     if(n>=2||!(e.status===429||e.code==='busy'||e.code==='slow')){
      if(e.seen)e.message=title+e.message;
      throw e;
     }
     upNote(m,title+'正在重试 '+(n+1)+'/2');
     await new Promise(r=>setTimeout(r,650*(n+1)));
    }
   }
  };
  upNote(m,title+'正在核对已传进度…');
  const {next}=await step('openUpload',{name:f.name,size:f.size});
  if(!Number.isSafeInteger(next)||next<0||next>job.known||next>f.size||next!==f.size&&next%UP_CHUNK)throw upError(title+'进度无法核实，请移除此件后重新选择。');
  for(let at=next;at<f.size;at+=UP_CHUNK){
   if(!live())throw upError('附件已暂停。');
   upNote(m,title+'已传 '+Math.floor(100*at/f.size)+'% · '+weight(at)+' / '+weight(f.size));
   const end=Math.min(at+UP_CHUNK,f.size);
   let block;
   try{block=new Uint8Array(await f.slice(at,end).arrayBuffer());if(block.length!==end-at)throw Error()}
   catch{throw upError(title+'已移动、修改或无法读取，请重新选择此件。')}
   const sum=await upHash(block);
   job.hashes.set(sum,32*(at/UP_CHUNK));job.known=end;
   const ack=await step('appendUpload',{offset:at,sha256:upHex(sum),bytes:upBase64(block)});
   if(ack.next!==end)throw upError(title+'分块回执不匹配，再次点发送可续传。');
  }
  refs.push({upload:job.upload,number:fileOrder.get(f),seal:upHex(await upHash(job.hashes))});
 }
 if(refs.length)upNote(m,'已上传 '+refs.length+' 件 · 正在核验原件并提交…');
 return refs;
}
function startDraft(chosen=bot(),fromPicker=false){
 switching=null;restoreEditor=false;
 if(post)return;
 if(!bots.length)return manage();
 if(desk){
  if(!chosen||chosen.paused||!chosen.officeId||officeBot(chosen.officeId)!==chosen)return;
  if(chosen.key!==botId){
   if(!office.instance.selectPerson(chosen.officeId)||botId!==chosen.key)return notify('助手已变化，请重新选择。');
   if(fromPicker)$('recipient')?.focus({preventScroll:true});
   return;
  }
  desk.showWork=false;back=0;
 }
 const b=chosen&&!chosen.paused?chosen:bots.find(x=>!x.paused)||bots[0];
 revision++;drawer=false;pop='';screen='new';thread=record=null;drawn='';closeModal();leavePhotos();
 botId=b.key;chatId=itemId='';remember();shell();$(fromPicker?'recipient':'input')?.focus({preventScroll:true});
}
// 模型、推理强度、上下文占用和基础命令。数据取自 Orca 当前会话。
const tunes=new Map(),SLASH=[['model','切换模型'],['effort','调整推理强度'],['context','查看上下文占用'],['compact','压缩上下文，可附说明'],['clear','清空上下文，重新开始'],['new','新对话']];
const EFFORT={low:'低',medium:'中',high:'高',xhigh:'很高',max:'最高',minimal:'极低',none:'关闭'};
let tuneBusy=false,slashAt=0;
// A provider and its model ID form one selection. Drafts are already isolated
// per Bot. A later response from a previous picker must not win a rapid switch.
const tuneHome=()=>screen==='new'?draftKey():chatId;
function rememberChoice(choice){
 const d=draft();
 d.tune=choice;(d.picks??=new Map()).set(choice.agent,choice);
}
function tuned(){
 const t=tunes.get(tuneHome());
 if(screen!=='new')return t||null;
 if(!t)return {models:[],commands:[],providers:[],fresh:true,loading:true};
 const choice=draft().tune;
 if(t.loading||!choice||choice.agent!==t.agent)return t;
 const model=t.models.find(x=>x.id===choice.model);
 if(!model||choice.effort&&!model.efforts.some(x=>x.value===choice.effort))
  return {...t,model:'',effort:'',notice:t.notice||'已选模型或强度不再可用，请重新选择。'};
 return {...t,model:choice.model,effort:choice.effort,notice:''};
}
async function loadNew(requested='',force=false){
 if(!session||!online||screen!=='new'||post||office&&!desk||bot()?.paused)return;
 const key=tuneHome(),prev=tunes.get(key),d=draft(),at=gen,target=botId;
 if(d.restoring)return;
 if(!d.createId&&!d.restoreChecked){
  d.restoreChecked=true;
  let prior;
  try{prior=sessionStorage.getItem(newSlot(target,d))}catch{}
  if(prior){
   d.createId=prior;d.checkFirst=true;d.restoring=true;
   try{await inspectNew(d)}catch{if(session&&at===gen)upNote(d,'请先核对上次新建记录，未自动提交。',true)}
   delete d.restoring;
   if(at!==gen||screen!=='new'||target!==botId||d!==draft())return;
  }
 }
 if(!force&&!requested&&prev&&(prev.loading||dateNow()-prev.got<60000))return;
 const agent=requested||d.tune?.agent||prev?.agent||'';
 if(!force&&requested&&prev?.agent===agent&&prev?.models.length)return;
 const next={providers:prev?.providers||[],agent,models:[],commands:[],model:'',effort:'',fresh:true,loading:true};
 tunes.set(key,next);if(target===botId)showTune();
 const current=()=>session&&at===gen&&drafts.get(key)===d&&tunes.get(key)===next;
 let data;
 try{
  data=await api('newOptions',{bot:target,epoch,...(agent?{agent}:{}),refresh:force},true);
  if(!Array.isArray(data.providers)||!Array.isArray(data.models)||(agent&&data.agent!==agent))throw Error();
 }catch(e){
  data={...next,notice:e.seen?e.message:'未能读取新对话供应商，请刷新重试。'};
 }
 if(!current())return;
 const saved=d.picks?.get(data.agent);
 const choice=saved||{agent:data.agent,model:data.model,effort:data.effort||''};
 if(d.tune?.agent!==data.agent||!saved){
  d.tune=choice;
  if(choice.model)(d.picks??=new Map()).set(choice.agent,choice);
 }
 tunes.set(key,{...data,got:dateNow(),fresh:true,loading:false});
 if(screen==='new'&&target===botId){showTune();updateSend()}
}
function drawNew(el,t,m,row,keep){
 const agent=t.providers.find(x=>x.id===t.agent);
 const pills=t.providers.map(p=>p.reason?
  `<button type="button" disabled title="${esc(p.reason)}">${esc(p.label+' · '+p.reason)}</button>`:
  row('setProvider',p.id,p.label,p.id===t.agent)).join('');
 const models=t.models.map(x=>row('setModel',x.id,x.label,x.id===t.model)).join('');
 const levels=m?.efforts.map(e=>row('setEffort',e.value,EFFORT[e.value]||e.label,e.value===t.effort)).join('');
 const same=el.dataset.agent===t.agent;el.dataset.agent=t.agent||'';
 el.innerHTML=`<section class="supplier"><h3>供应商<button type="button" data-cmd="reloadProviders" ${t.loading?'disabled':''}>刷新</button></h3>
 <div class="levels agents">${pills}</div></section>
 <section><h3>模型${agent?'<span>'+esc(agent.label)+'</span>':''}</h3>
 ${t.loading?'<p role="status">正在读取模型…</p>':t.notice?'<p role="status">'+esc(t.notice)+'</p>':''}
 <div class="models">${models}</div></section>
 ${m?'<section><h3>推理强度</h3><div class="levels">'+(levels||'<p>此模型不支持调整。</p>')+'</div></section>':''}
 <small>只用于这次新对话，助手默认设置不变。</small>`;
 const list=el.querySelector('.models');
 list.scrollTop=same?keep:0;
 if(!same&&m){const active=list.querySelector('[aria-pressed=true]');if(active)list.scrollTop=Math.max(0,active.offsetTop-list.offsetTop-list.clientHeight/2+20)}
}

const effortName=(t,v)=>EFFORT[v]||t.models.find(m=>m.id===t.model)?.efforts.find(e=>e.value===v)?.label||v||'默认';
const tokens=n=>n>=1e6?(n/1e6).toFixed(n%1e6?1:0)+'M':n>=1000?Math.round(n/1000)+'K':String(n);
async function loadTune(force=false){
 if(office&&!desk)return;
 if(screen==='new')return loadNew('',force);
 const key=tuneHome();if(!session||!online||!key||tuneBusy||!['chat','new'].includes(screen))return;
 const t=tunes.get(key),wait=t?.task?.state==='running'?4000:thread?.busy?9000:20000;
 if(!force&&t&&dateNow()-t.got<wait)return;
 tuneBusy=true;const at=gen,b=botId;
 try{
  const v=await api('tuning',{...context(),item:'',chat:key});
  if(at!==gen||!session)return;
  const was=t?.task;tunes.set(key,{...v,got:dateNow()});
  if(was?.state==='running'&&v.task&&v.task.state!=='running'&&key===chatId){notify((v.task.command==='clear'?'清空上下文':'压缩上下文')+(v.task.state==='done'?'已完成。':'未完成，可能是内容太少，也可在 Orca 核对。'));last=0;setTimeout(()=>sync(true,false))}
  if(b===botId)showTune();
 }catch{if(at===gen)tunes.set(key,{models:[],commands:[],...(t||{}),got:dateNow()})}
 finally{tuneBusy=false;if(at===gen&&session&&online&&key!==tuneHome())queueMicrotask(()=>loadTune())}
}
function showTune(){
 const el=$('tune');if(!el)return;
 const t=tuned();
 if(!t?.models.length&&!t?.fresh){el.innerHTML='';closeTune();return}
 if(t?.fresh){
  const label=t.providers.find(x=>x.id===t.agent)?.label;
  const selected=t.models.find(x=>x.id===t.model)?.label||'请选择模型';
  const caption=t.loading?'读取模型…':(label?label+' · ':'')+selected;
  el.innerHTML=`<button id="tuneBtn" data-cmd="tune" aria-haspopup="dialog" aria-expanded="${!!$('tunePop')}" aria-label="供应商与模型，${esc(caption)}"><span class="ellipsis">${esc(caption)}</span>${t.effort?'<em>'+esc(effortName(t,t.effort))+'</em>':''}${icon('down',13)}</button>`;
  if($('tunePop'))drawTune();
  return;
 }
 const m=t.models.find(x=>x.id===t.model),c=t.context,p=c?Math.min(100,Math.round(c.percent)):null,run=t.task?.state==='running';
 const tip=run?(t.task.command==='clear'?'正在清空…':'正在压缩…'):'';
 el.innerHTML=`<button id="tuneBtn" data-cmd="tune" aria-haspopup="dialog" aria-expanded="${!!$('tunePop')}" aria-label="模型 ${esc(m?.label||t.model||'默认')}，推理强度 ${esc(effortName(t,t.effort))}${p===null?'':'，上下文已用 '+p+'%'}">
 ${p===null?'':`<i class="ring${p>=85?' hot':p>=65?' warm':''}" style="--p:${p}"></i><span class="pct">${p}%</span>`}<span class="ellipsis">${esc(tip||m?.label||t.model||'默认模型')}</span>${tip?'':`<em>${esc(effortName(t,t.effort))}</em>`}${icon('down',13)}</button>`;
 if($('tunePop'))drawTune();
}
function openTune(){closeSlash();if(!tuned()?.models.length&&screen!=='new')return notify('暂时读不到模型设置，请稍后再试。');const el=document.createElement('div');el.id='tunePop';el.setAttribute('role','dialog');el.setAttribute('aria-label','模型与推理强度');$('dock').querySelector('.composer').append(el);drawTune();$('tuneBtn')?.setAttribute('aria-expanded','true');if(screen!=='new')loadTune(true)}
function closeTune(){if($('tunePop')){$('tunePop').remove();$('tuneBtn')?.setAttribute('aria-expanded','false')}}
function drawTune(){
 const t=tuned(),el=$('tunePop');if(!t||!el)return;
 const m=t.models.find(x=>x.id===t.model),c=t.context,keep=el.querySelector('.models')?.scrollTop||0;
 const row=(cmd,v,label,on)=>`<button data-cmd="${cmd}" data-id="${esc(v)}" aria-pressed="${on}"><span class="ellipsis">${esc(label)}</span>${on?icon('check',16):''}</button>`;
 if(t.fresh)return drawNew(el,t,m,row,keep);
 el.innerHTML=(c?`<section class="usage"><h3>上下文<span>${c.window&&c.used!=null?`${tokens(c.used)} / ${tokens(c.window)}　`:''}${c.estimate?'约 ':''}${Math.round(c.percent)}%</span></h3><progress max="100" value="${Math.min(100,c.percent)}"></progress></section>`:(t.fresh?'':'<section><h3>上下文</h3><small>当前会话暂未提供占用数据。</small></section>'))+
 `<section><h3>推理强度</h3><div class="levels">${m?.efforts.length?m.efforts.map(e=>row('setEffort',e.value,EFFORT[e.value]||e.label,e.value===t.effort)).join(''):'<p>此模型不支持调整。</p>'}</div></section>
 <section><h3>模型</h3><div class="models">${t.models.map(x=>row('setModel',x.id,x.label,x.id===t.model)).join('')}</div></section>
 <small>${t.fresh?'用于即将新建的对话。':'只影响当前对话，下一条消息起生效。'}</small>`;
 el.querySelector('.models').scrollTop=keep;
}
async function setTune(key,value){
 const t=tuned();if(!t)return;
 if(post)throw Error('发送结束后再切换模型。');
 if(t.fresh){
  const m=t.models.find(x=>x.id===(key==='model'?value:t.model));
  if(t.loading||!m||key==='effort'&&!m.efforts.some(x=>x.value===value))return;
  const effort=key==='effort'?value:m.id===t.model?t.effort:m.defaultEffort||'';
  rememberChoice({agent:t.agent,model:m.id,effort});showTune();return;
 }
 const at=chatId;human=true;
 const v=await api('setTuning',{...context(),item:'',key,value});
 tunes.set(at,{...v,got:dateNow()});if(at===chatId)showTune();
}
async function command(name,text='',confirm=false){
 const target=draft(),before=target.text,origin=chatId,at=gen;
 if(post||target.files.length||target.quote||target.commanding)return;
 target.commanding=true;
 try{
 human=true;const r=await api('command',{...context(),item:'',command:name,text,confirm,id:id()});
 if(at!==gen||origin!==chatId||!session||target!==draft())return;
 if(target.text===before)pickDone();
 notify(r.state==='done'?(name==='clear'?'已清空上下文。':'已压缩上下文。'):r.state==='failed'?'命令未完成，可能是内容太少，也可在 Orca 核对。':name==='clear'?'正在清空上下文…':'正在压缩上下文，可能需要几分钟。');
 await loadTune(true);if(r.state!=='running')sync(true,false);
 }finally{delete target.commanding}
}
function askClear(){const scope=JSON.stringify(context());openModal('command','清空上下文？','<p>助手将不再记得这个对话之前的内容。此操作不能撤销，需要保留的结论请先记下。</p>',btn('close','取消')+btn('clearYes','清空','primary'));if(modal?.type==='command')modal.scope=scope}
function slashRows(){
 if(!session||!$('input')||post||draft().files.length||draft().quote)return [];
 const m=/^\/([a-z]*)$/i.exec($('input')?.value||'');if(!m)return[];
 const t=tuned();
 return SLASH.filter(([n])=>n.startsWith(m[1].toLowerCase())&&(screen!=='new'||['model','effort'].includes(n))&&(!['clear','compact'].includes(n)||t?.commands?.includes(n))&&(!['model','effort','context'].includes(n)||t?.models.length));
}
function closeSlash(){$('slash')?.remove()}
function showSlash(){
 const rows=slashRows();if(!rows.length)return closeSlash();
 closeTune();slashAt=Math.min(slashAt,rows.length-1);let el=$('slash');
 if(!el){el=document.createElement('div');el.id='slash';el.setAttribute('role','listbox');el.setAttribute('aria-label','命令');$('dock').querySelector('.composer').append(el)}
 el.innerHTML=rows.map(([n,s],i)=>`<button role="option" data-cmd="slash" data-id="${n}" aria-selected="${i===slashAt}"><b>/${n}</b><span class="ellipsis">${s}</span></button>`).join('');
}
async function pickSlash(n){
 if(post||draft().files.length||draft().quote)return closeSlash();
 closeSlash();const input=$('input');
 if(n==='compact'){input.value='/compact ';draft().text=input.value;fitInput();updateSend();input.focus();return}
 input.value='';draft().text='';fitInput();updateSend();
 if(n==='clear')return askClear();
 if(n==='new')return startDraft();
 openTune();
}
// 只截取整行基础命令。其他以 / 开头的文字照常发给助手，例如技能名。
async function slashSend(){
 const m=/^\/(model|effort|context|compact|clear|new)(?:\s+([\s\S]*))?$/i.exec(draft().text.trim());
 if(!m||draft().files.length||draft().quote)return false;
 const target=draft(),before=target.text;
 const n=m[1].toLowerCase(),arg=(m[2]||'').trim(),t=tuned();closeSlash();
 try{
  if(n==='compact'){if(screen==='new'||!t?.commands.includes(n))notify('当前对话不支持压缩。');else await command(n,arg)}
  else if(n==='clear'){if(screen==='new'||!t?.commands.includes(n))notify('当前对话不支持清空。');else askClear()}
  else if((n==='model'||n==='effort')&&arg){
   const q=arg.toLowerCase(),list=n==='model'?t?.models.map(x=>[x.id,x.label]):t?.models.find(x=>x.id===t.model)?.efforts.map(e=>[e.value,EFFORT[e.value]||e.label]);
   const hit=list?.find(x=>x.some(y=>y.toLowerCase()===q))||(n==='model'&&(l=>l?.length===1?l[0]:null)(list?.filter(x=>x.some(y=>y.toLowerCase().includes(q)))));
   if(!hit){notify('没有找到这个选项，请从列表中选择。');openTune()}
   else{await setTune(n,hit[0]);if(!session||target!==draft()||target.text!==before)return true;pickDone();notify((n==='model'?'已切换到 ':'推理强度已设为 ')+hit[1]+'。')}
  }else await pickSlash(n);
 }catch(e){notify(errorText(e))}
 return true;
}
function pickDone(){draft().text='';if($('input')){$('input').value='';fitInput()}updateSend()}
document.addEventListener('input',e=>{if(e.target.id==='input'){slashAt=0;showSlash()}});
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229)return;
 if(e.key==='Escape'&&($('slash')||$('tunePop'))){e.preventDefault();e.stopImmediatePropagation();closeSlash();closeTune();$('input')?.focus();return}
 if(e.target.id!=='input'||!$('slash')||e.shiftKey)return;
 const rows=slashRows();
 if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();slashAt=(slashAt+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;showSlash()}
 else if(['Enter','Tab'].includes(e.key)&&rows[slashAt]){e.preventDefault();e.stopImmediatePropagation();pickSlash(rows[slashAt][0])}
},true);
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#tunePop,#tuneBtn'))closeTune();if(!e.target.closest('#slash,#input'))closeSlash()});
// Persist only an opaque operation number in this authenticated tab. Never
// put a draft, file, native session identifier or provider in browser storage.
const newSlot=(owner,m)=>(m.officeNew?'desk-new-op/':'new-op/')+view+'/'+owner;
function pinNew(owner,m){
 if(!m.createId)m.createId=id();
 try{sessionStorage.setItem(newSlot(owner,m),m.createId)}catch{}
}
function finishNew(owner,m){
 try{if(sessionStorage.getItem(newSlot(owner,m))===m.createId)sessionStorage.removeItem(newSlot(owner,m))}catch{}
 delete m.createId;delete m.attemptChoice;delete m.checkFirst;delete m.nonce;
 delete m.sentOp;delete m.sentCopy;delete m.canReset;delete m.checkedChat;
}
window.addEventListener('beforeunload',e=>{
 if(!session||!post&&![...outbox.values()].some(x=>hasContent(x.m))&&![...drafts].some(([k,d])=>(k.startsWith('new-')||d.officeNew)&&d.createId&&(d.text||d.files.length)))return;
 e.preventDefault();e.returnValue='';
});
function recoveryModal(m,msg,r){
 if(m.officeNew){
  if(desk&&m===drafts.get(draftKey())){
   if(!r)m.checkFirst=true;
   m.canReset=!!r&&['refused','occupied'].includes(r.phase);
   m.checkedChat=r?.phase==='submitted'?r.key:'';
   upNote(m,msg,true);deskResults();updateSend();
  }
  return;
 }
 const current=bot();
 const destination=current?.chats.find(c=>c.key===r?.key&&!c.closed&&!c.home);
 const hint=m.text||m.files.length?'正文和附件仍在当前页的原草稿中，请勿刷新。':'刷新后仅保留核对编号。请核对后再恢复另存的文字和附件。';
 const actions=(destination?btn('seeNew','查看原对话'):'')+(r?btn('resetNew','已核对，重新准备'):btn('inspectNew','查询发送结果','primary'));
 openModal('newResult','核对新对话',`<p>${esc(msg)}</p><p>${hint}</p>`+(r?'<small>重新准备只解除本页关联。确认没有重复后，再亲自点发送。</small>':''),btn('close','返回')+actions);
 if(modal?.type==='newResult')Object.assign(modal,{draft:m,op:m.createId,owner:current.key,destination:destination?.key,checked:!!r});
}
async function inspectNew(m){
 if(!m.createId||screen!=='new'||m!==draft()||post)return;
 const at=gen,owner=botId,op=m.createId;
 const r=await api('new',{...context(),inspect:true,id:op},true);
 if(!session||gen!==at||screen!=='new'||owner!==botId||m!==draft()||op!==m.createId||post)return;
 const submitted=r.phase==='submitted';
 if(m.officeNew&&submitted&&r.key){
  // Read the bound creation and, when available, the exact first-send
  // receipt. A same-text message, chat timestamp or another tab is no proof.
  const current=()=>session&&online&&gen===at&&desk&&screen==='new'&&owner===botId&&m===draft()&&op===m.createId&&!post;
  let confirmed=['success','accepted','queued'].includes(r.receipt);
  if(!confirmed&&m.sentOp){
   const t=await api('chat',{bot:owner,chat:r.key,item:'',epoch,lookup:m.sentOp});
   if(!current())return;
   confirmed=t.queried?.id===m.sentOp&&t.queried.received===true;
  }
  if(confirmed){
   const snap=await api('snapshot',{deskView:true});
   if(!current())return;
   if(snap.epoch!==epoch)return conceal(true);
   adopt(snap);if(!current())return;
   if(bot().chats.some(c=>c.key===r.key&&!c.closed&&!c.home)){
    const unchanged=m.sentCopy&&sameDraft(m,m.sentCopy);
    if(m.failedId)outbox.delete(m.failedId);
    finishNew(owner,m);delete m.failedId;
    if(unchanged){dropDraft(m);drafts.delete(draftKey());tunes.delete(draftKey())}
    else upNote(m,'已核对上一次收件。当前编辑内容未发送。');
    deskChats.set(owner,r.key);deskContinue(r.key);return;
   }
  }
 }
 const msg=submitted?(r.label||'收件状态未知')+'。请先查看原对话，勿重复发送。':({
  absent:'没有查到本次建聊记录。请先核对列表，再决定是否继续。',
  unknown:'创建回执不完整。请先核对聊天列表和实际收件情况，不会自动补发。',
  refused:'Orca 已拒绝创建，未发送首条。核对设置后可另作新建。',
  missing:'返回的会话当前不可用，请核对所属助手和聊天列表。',
  occupied:'原对话已有记录、正在使用或目标状态已变化。本次没有续发，请查看原对话。',
  emptyCheck:'Orca 返回的是已有对话。尚未提交首条，点发送时会重新核验是否仍为空及设置是否匹配。',
  created:'已收到新对话编号，尚未提交首条。点发送时将重新核实同一目标。'
 })[r.phase]||'无法确认上次结果，请先核对聊天列表。';
 if(r.launch&&!m.attemptChoice){
  m.attemptChoice=r.launch;
  if(!m.tune){rememberChoice(r.launch);tunes.delete(tuneHome())}
 }
 m.checkFirst=submitted||['unknown','refused','missing','occupied'].includes(r.phase);
 upNote(m,msg,true);recoveryModal(m,msg,r);
}
function validRecovery(m){
 return m?.type==='newResult'&&screen==='new'&&!post&&m.owner===botId&&draft()===m.draft&&m.op===m.draft.createId;
}
function pendingText(m){
 const refs=m.files.map(f=>upRef(fileOrder.get(f),f.name)+' '+f.name);
 return [m.quote?'引用 · '+(m.quote.caption||m.quote.text||'原消息'):'',m.text,...refs].filter(Boolean).join('\n');
}
function loadEditor(m){
 const t=$('input');
 if(!t||m!==drafts.get(draftKey()))return;
 t.value=m.text;chips();fitInput();
}
// Keep an independent snapshot for the original attempt. File objects are
// immutable and retain their upload state and stable reference numbers.
function copyDraft(m){
 return {...m,files:[...m.files],autoRefs:m.autoRefs?.slice(),quote:m.quote?{...m.quote}:null,retired:m.retired?new Set(m.retired):undefined};
}
function sameDraft(a,b){
 return !!a&&!!b&&a.text===b.text&&a.files.length===b.files.length&&a.files.every((f,n)=>f===b.files[n])&&
  ['key','file','item','text'].every(k=>a.quote?.[k]===b.quote?.[k]);
}
function beginSend(m,initial,data,fresh,prior){
 const editor=drafts.get(initial);
 const same=!prior||editor?.failedId===prior.id&&sameDraft(editor,m)&&!compositions.has($('input'));
 if(prior){outbox.delete(prior.id);queries.delete(prior.id);pinSend(prior,false)}
 if(fresh&&m.failedId){outbox.delete(m.failedId);delete m.failedId}
 // A refused native call already owns its nonce. Pre-admission failures
 // reuse the nonce so two simultaneous clicks cannot create two sends.
 const x={id:prior&&!prior.reserved?prior.id:id(),bot:data.bot,key:initial,m,fresh,phase:'sending',
  at:prior?.at||Date.now(),where:{...data},label:prior?'正在核对原会话…':m.files.length?'准备上传…':'发送中…',
  retryOf:prior?.retryOf,preview:pendingText(m),turnKey:thread?.turnKey,creating:fresh,submitted:false,
  channelKey:prior?prior.channelKey:thread?.channelKey,runtimeKey:thread?.runtimeKey};
 sending=x;outbox.set(x.id,x);
 if(same){
  const next={text:'',files:[],officeNew:!!m.officeNew};drafts.set(initial,next);loadEditor(next);
 }else if(editor?.failedId===prior.id)delete editor.failedId;
 updateSend();showOutgoing(x,true);
 return x;
}
function failSend(x,why,unknown=false,display=true){
 const m=x.m,current=drafts.get(x.key);
 x.phase=unknown?'unknown':'failed';
 x.label=(unknown?'结果待核对 · ':'发送失败 · ')+why;
 if(!unknown)pinSend(x,false);
 if(!m)return;
 delete m.transferring;delete m.nonce;
 if(x.fresh||!unknown){
  // Never overwrite a subsequent draft. For a creation, keep the creation
  // nonce on the original draft so another click can only inspect it.
  if(x.fresh&&hasContent(current)&&current!==m){
   const k=id();
   outbox.set(k,{id:k,bot:x.bot,key:x.key,fresh:true,m:current,preview:pendingText(current),phase:'held',label:'下一条草稿 · 尚未发送'});
  }
  if(x.fresh||!hasContent(current)&&!(here(x)&&compositions.has($('input')))){
   const editor=x.fresh?m:copyDraft(m);
   drafts.set(x.key,editor);editor.failedId=x.id;
   if(display&&here(x))loadEditor(editor);
  }
  if(x.fresh)upNote(m,why,true);
  else if(drafts.get(x.key)?.failedId===x.id)upNote(drafts.get(x.key),m.files.length?m.files.length+' 件 · 点击附件插入编号':'');
 }
 if(display)showOutgoing(x,true);
}
function recoverSend(k){
 const x=outbox.get(k);
 if(!x||!here(x)||!x.m||!['failed','held'].includes(x.phase)||post||!$('input'))return;
 if(hasContent(draft())||draft().createId||compositions.has($('input')))return notify('输入框还有草稿，请先保留当前内容，再取回这条。');
 const editor=x.fresh?x.m:copyDraft(x.m);
 drafts.set(x.key,editor);editor.failedId=k;
 if(editor.quote&&thread)checkQuote(context(),thread,record);
 loadEditor(editor);showOutgoing(x);$('input').focus({preventScroll:true});
}
async function send(prior=null){
 if(parked||post||!online||!$('input')||!session||office&&!desk||desk&&(!officeBot(desk.id)||officeBot(desk.id)!==bot()||bot().paused))return;
 if(weak||!loopback&&!navigator.onLine)return notify('恢复连接并核对前暂停发送，草稿已保留。');
 if(!prior){
  const origin=$('input');
  if($('send').disabled||compositions.has($('input'))||await slashSend()||post||!online||origin!==$('input')||$('send').disabled||compositions.has($('input')))return;
  const previous=outbox.get(draft().failedId);
  if(previous&&!previous.fresh&&previous.phase==='failed'&&here(previous)&&sameDraft(draft(),previous.m))prior=previous;
 }
 if(prior&&(!here(prior)||outbox.get(prior.id)!==prior||prior.phase!=='failed'||prior.fresh||!prior.m||
   prior.where.epoch!==epoch||prior.where.bot!==botId||prior.where.chat!==chatId||chat()?.closed||bot()?.paused))return notify('目标已变化，未发送。请核对原会话。');
 // Never rebind an unverified draft to a history that arrived after
 // the original click, even if the visible conversation id is unchanged.
 if(prior&&!prior.channelKey)return notify('未取得原会话历史，未发送。请核对当前对话并编辑草稿后再发。');
 const room=desk,officeId=room?.id;
 const m=prior?copyDraft(prior.m):draft(),at=revision,started=gen,initial=draftKey(),fresh=screen==='new';
 if(m.quote?.file){
  const next=Math.max(0,...m.files.map(f=>fileOrder.get(f)))+1,label=upRef(next,m.quote.caption);
  if(m.retired?.has(label)&&m.text.includes(label))return notify('请先核对正文中的'+label+'，它与引用的历史附件重号。');
 }
 if(fresh&&(m.restoring||m.checking))return;
 if(fresh&&m.checkFirst)return m.officeNew?deskInspect(m):inspectNew(m);
 if(!fresh&&!prior&&!thread?.turnKey){
  const label=thread?.channelKey?'发送失败 · 当前轮次尚未就绪，未发送。':
   '发送失败 · 未取得原会话历史，未发送。请核对当前对话并编辑草稿后再发。';
  m.failedId=id();
  const stopped={id:m.failedId,m:copyDraft(m),bot:botId,key:initial,phase:'failed',preview:pendingText(m),label,
   at:Date.now(),where:context(),channelKey:thread?.channelKey,runtimeKey:thread?.runtimeKey};
  outbox.set(stopped.id,stopped);showOutgoing(stopped,true);return sync(false,false);
 }
 let data=prior?{...prior.where}:context(),destination=null,launch;
 if(fresh){
  const t=tuned();
  if(!t?.model||t.loading||!t.models.some(x=>x.id===t.model)||!t.providers.some(x=>x.id===t.agent&&!x.reason)){
   notify(t?.loading?'正在读取模型，请稍候。':t?.notice||'请先选择供应商和模型。');
   if(!$('tunePop')&&t)openTune();return;
  }
  launch={agent:t.agent,model:t.model,effort:t.effort||''};
  if(m.attemptChoice&&['agent','model','effort'].some(k=>m.attemptChoice[k]!==launch[k]))
   return recoveryModal(m,'上次尝试与当前选择不同。请先核对，避免把原草稿投到其他模型。');
  rememberChoice(launch);pinNew(data.bot,m);m.attemptChoice=launch;
 }
 post=true;
 if(desk&&screen==='chat'&&desk.showWork){desk.showWork=false;deskPanels()}
 const x=beginSend(m,initial,data,fresh,prior);
 const live=()=>started===gen&&session&&online&&x===sending&&data.epoch===epoch&&outbox.get(x.id)===x&&
  (!fresh||(room?officeBot(officeId)?.key===data.bot&&!officeBot(officeId).paused:at===revision&&screen==='new'&&data.bot===botId));
 try{
  if(prior){
   // User gesture only. Read this exact target again, independently of the
   // currently painted thread. Missing turn data never falls back to sending.
   const state=await api('chat',data);
   if(!live())return;
   const existing=state.receipts?.find(r=>r.id===prior.id);
   if(existing&&existing.status!=='refused'){
    outbox.delete(x.id);x.id=prior.id;outbox.set(x.id,x);pinSend(x,true);
    x.phase='unknown';x.label='已查到这次发送的记录，请先查询发送结果。';showOutgoing(x);return;
   }
   if(state.unavailable||!state.channelKey||state.channelKey!==x.channelKey)
    throw upError('无法确认原会话，未发送。请先核对原会话。');
   if(existing?.status==='refused')x.retryOf=prior.id;
   if(!state.turnKey)throw upError('当前轮次仍未就绪，未发送。请稍后重试。');
   x.channelKey=state.channelKey;x.runtimeKey=state.runtimeKey;x.turnKey=state.turnKey;
   x.label=m.files.length?'准备上传…':'重新发送中…';showOutgoing(x);
  }
  if(fresh){
   human=true;const req=await api('new',{...data,id:m.createId,launch,human:true},true);
   if(!live())return;
   const snap=await api('snapshot',room?{deskView:true}:{});
   if(!live())return;
   if(room&&snap.epoch!==data.epoch)return conceal(true);
   const b=snap.bots.find(x=>x.key===data.bot);
   if(room&&(!b||b.paused||officeBot(officeId,snap.bots)!==b))return conceal(true);
   if(!b?.chats.some(c=>c.key===req.key&&!c.home&&!c.closed)||snap.epoch!==data.epoch)throw Error();
   if(hasContent(drafts.get(req.key))||room&&[...outbox.values()].some(other=>other.key===req.key&&other.m))
    throw Object.assign(Error('目标空对话另有本页草稿，请先核对。两份草稿均已保留。'),{seen:true});
   bots=snap.bots;epoch=snap.epoch;savedBots=!!snap.saved;selectionNotice=snap.notice||'';prunePhotos();
   destination=b;data={...data,chat:req.key,item:''};x.creating=false;
  }
  if(!live())return;
  m.transferring=!!m.files.length;
  const files=await uploadFiles(m,data,live,x.runtimeKey);
  if(!live())return;
  delete m.transferring;
  if(prior&&files.length){
   const latest=await api('chat',data);
   if(!live())return;
   if(!latest.turnKey||latest.channelKey!==x.channelKey||latest.runtimeKey!==x.runtimeKey)
    throw upError('上传期间会话已变化，未发送。请核对后重试。');
   x.turnKey=latest.turnKey;
  }
  const quote=m.quote?{key:m.quote.key,file:m.quote.file,item:m.quote.item,text:m.quote.text,...(data.back?{back:data.back}:{})}:null;
  if(fresh)m.checkFirst=true;
  if(fresh&&room){
   m.sentOp=x.id;
   m.sentCopy={text:m.text,files:[...m.files],quote:m.quote};
  }
  x.submitted=true;pinSend(x,true);
  const out=await api('send',{...data,text:m.text,id:x.id,files,quote,...(fresh?{intent:m.createId}:{turnKey:x.turnKey,retryOf:x.retryOf})},!!files.length);
  if(!live())return;
  if(out.status==='refused'){
   x.retryOf=x.id;x.reserved=true;m.checkFirst=false;failSend(x,'未被接收，草稿已保留。请检查后再发。');
  }else if(!['queued','accepted','success'].includes(out.status)){
   failSend(x,'尚未取得收件回执，请先核对原对话。已保留草稿，勿重复发送。',true);
  }else{
   pinSend(x,false);
   x.phase='sent';x.label=out.label||(out.status==='queued'?'已排队':'已接收');
   // Keep the local preview until the exact native history item or its
   // matching admission has arrived. Do not touch the next editor's value.
   const retained=drafts.get(x.key);
   if(retained&&retained!==m&&retained.files.some(f=>m.files.includes(f))){
    // The user edited a copy while retrying. Keep its previews alive.
    dropDraft({files:m.files.filter(f=>!retained.files.includes(f))});
   }else dropDraft(m);
   delete x.m;
   if(fresh){
    const visible=here(x);
    finishNew(data.bot,m);
    const next=drafts.get(initial);
    delete next.officeNew;drafts.set(data.chat,next);drafts.delete(initial);
    for(const row of outbox.values())if(row.key===initial&&row.bot===data.bot){row.key=data.chat;row.fresh=false}
    tunes.delete(initial);
    if(room){
     deskChats.set(data.bot,data.chat);
     if(!visible){rail();refreshOffice();return}
     desk.showWork=false;
    }
    screen='chat';select(destination,data.chat);expandedBots.set(botId,true);
    thread=record=null;drawn='';$('recipient')?.closest('.recipient')?.remove();
    rail();topbar();showTune();revealHistory();
   }
   showOutgoing(x,true);
  }
 }catch(e){
  if(!live())return;
  if(fresh&&e.seen&&['input','upload','quota','rejected','provider','halt','pending','native'].includes(e.code))m.checkFirst=false;
  if(fresh&&(!e.seen||['creationUnknown','createRefused','submitted','duplicate','occupied'].includes(e.code)))m.checkFirst=true;
  const msg=e.seen?e.message:x.creating?'请核对是否已创建独立会话。':m.transferring?'附件读取或传输中断，请检查文件后再点发送续传。':'连接中断，请核对收件状态。';
  const beforeAdmission=e.seen&&['turn','halt','input','native','closed','upload','size','quota','rejected','provider','pending','quote','busy','limit','slow','book'].includes(e.code);
  if(x.submitted&&e.seen&&e.code==='rejected'){
   x.reserved=true;x.retryOf=x.id;
  }
  failSend(x,msg,x.submitted&&!beforeAdmission||x.creating&&(!e.seen||e.code==='creationUnknown'));
  if(x.creating&&(!room||m.checkFirst))recoveryModal(m,msg);
 }finally{
  if(started===gen&&sending===x){
   delete m.transferring;post=false;sending=null;updateSend();deskResults();sync(!!room&&fresh,here(x));
  }
 }
}
async function loadOlder(){
 if(!thread?.older||activeFetch)return;
 back++;olderHeight=$('feed').scrollHeight;
 await sync(false,false);
}
// 大文件分段读取。每一段都由服务端重新核对登录、授权、交付记录和文件是否变化。
const WHOLE=8*1024*1024,PIECE=2*1024*1024;
function fileJob(key){
 const source=fileOwner(key),file=source?.files.find(f=>f.id===key);
 if(!file)throw Object.assign(Error('附件已经更新，请重新打开。'),{seen:true});
 const scope=inspection(),from=source.of||source,side=scope?.record===from,item=side||from===record,where=side?scope.ctx:context();
 return {file,inside:!!source.of,where,action:item?'file':'chatFile',body:{...where,message:source.key,stamp:source.stamp,file:key}};
}
// 事项在下载期间更新时，确认文件仍在交付记录中再继续，不混用新旧内容。
async function askFile(job,more){
 try{return await api(job.action,{...job.body,...more},true,false,job.stop)}
 catch(e){
  if(job.stop?.aborted||e.code!=='stale'||job.action!=='file')throw e;
  const v=await api('item',job.where);
  if(!job.inside&&!v.files.some(f=>f.id===job.file.id))throw e;
  job.body.stamp=v.stamp;return api(job.action,{...job.body,...more},true,false,job.stop);
 }
}
async function pull(job,live,progress=()=>{}){
 const parts=[],size=job.file.size;
 if(size===0)return askFile(job,{offset:0});
 for(let at=0;at<size;at+=PIECE){
  let blob;
  for(let n=0;;n++){
   if(!live())throw Object.assign(Error('已停止读取。'),{seen:true,code:'halt'});
   try{blob=await askFile(job,{offset:at});break}
   catch(e){
    if(at>0&&e.seen&&['asset','stale','denied'].includes(e.code))throw Object.assign(Error('下载途中文件有变化，已中止，避免拿到新旧混杂的内容。请重新打开后再下载。'),{seen:true,code:'file'});
    if(e.seen&&!['busy','slow','offline','service'].includes(e.code)||n>=3||!live())throw e;await new Promise(r=>setTimeout(r,700*(n+1)))}
  }
  if(!live())throw Object.assign(Error('已停止读取。'),{seen:true,code:'halt'});
  if(blob.size!==Math.min(PIECE,size-at))throw Error();
  parts.push(blob);progress(Math.min(1,(at+PIECE)/size));
 }
 return new Blob(parts);
}
async function getFile(key){
 const job=fileJob(key),rev=revision,held=vault;
 const raw=await pull(job,()=>session&&rev===revision&&held===vault);
 if(rev!==revision||held!==vault||!session||!fileOwner(key)?.files.some(f=>f.id===key))throw Error();
 return {...job.file,blob:raw.slice(0,raw.size,job.file.mime)};
}
// 切换对话不打断下载。退出、撤权、授权变化会立即停止并丢弃已读内容。
let transfer=null;
function endTransfer(){if(transfer){transfer.stop=true;transfer.controller.abort();transfer=null}$('transfer')?.remove()}
function showTransfer(t){
 let el=$('transfer');
 const host=$('modal').open?$('modal'):$('shell');
 if(!el){el=document.createElement('div');el.id='transfer';el.setAttribute('role','status');el.innerHTML='<span class="ellipsis"></span><progress max="1"></progress><b></b>'+btn('stopDownload','取消','text-action')}
 if(el.parentElement!==host)host.append(el);
 el.querySelector('span').textContent=t.name;el.querySelector('progress').value=t.done;el.querySelector('b').textContent=Math.round(t.done*100)+'%';
}
async function download(key){
 if(transfer)return notify('正在下载「'+transfer.name+'」，请等待完成或先取消。');
 const job=fileJob(key),held=vault,t=transfer={name:job.file.name,done:0,stop:false,controller:new AbortController()};
 job.stop=t.controller.signal;
 const live=()=>session&&held===vault&&!t.stop;
 try{
  if(job.file.size>PIECE)showTransfer(t);
  const raw=await pull(job,live,n=>{t.done=n;if(live()&&job.file.size>PIECE)showTransfer(t)});
  if(!live())return;
  saveDownload(raw.slice(0,raw.size,'application/octet-stream'),job.file.name);
 }catch(e){if(e.code!=='halt')throw e}
 finally{if(transfer===t)endTransfer()}
}

// 网页在独立文档中显示。聊天样式进不去，网页样式出不来。沙箱禁止脚本、表单和跳转，
// 内容策略只允许内嵌数据，因此样式和 SVG 也发不出任何请求。同源权限只用来测量版面大小。
const dataURL=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result));r.onerror=()=>no(Error());r.readAsDataURL(blob)});
function isolatedPage(d,urls){
 const doc=new DOMParser().parseFromString(d.html,'text/html');
 const safe=v=>{const m=/^orca-res:(\d+)$/.exec(v);return m?urls[m[1]]||'':/^data:image\//i.test(v)?v:''};
 const css=t=>t.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi,(_,a,b,c)=>{const v=(a??b??c).trim();return 'url("'+(v[0]==='#'?v:/^data:(?:image|font|application)\//i.test(v)?v:safe(v)||'data:,').replace(/"/g,'\\22 ')+'")'});
 for(const n of doc.querySelectorAll('script,noscript,iframe,frame,frameset,object,embed,applet,link,meta,base,audio,video,source,track,template,portal,fencedframe,param'))n.remove();
 for(const n of doc.querySelectorAll('animate,animateMotion,animateTransform,set'))if(/href/i.test(n.getAttribute('attributeName')||''))n.remove();
 for(const n of doc.querySelectorAll('*')){
  if(n.localName==='style'){n.textContent=css(n.textContent);continue}
  for(const {name,value}of [...n.attributes]){
   const k=name.toLowerCase();
   if(/^on|^(?:srcdoc|srcset|action|formaction|ping|target|download|autofocus|integrity|nonce|crossorigin|is|contenteditable|loading|popover|popovertarget|accesskey)$/.test(k))n.removeAttribute(name);
   else if(k==='style')n.setAttribute(name,css(value));
   else if(['src','background','poster','data'].includes(k)){const v=safe(value);if(v)n.setAttribute(name,v);else n.removeAttribute(name)}
   else if((k==='href'||k==='xlink:href')&&value[0]!=='#'){const v=safe(value);if(v)n.setAttribute(name,v);else n.removeAttribute(name)}
  }
 }
 const policy=doc.createElement('meta'),base=doc.createElement('style');
 policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
 base.textContent=':where(html){color-scheme:light;background:#fff}:where(a[href="#orca-inert"]){cursor:default}';
 const charset=doc.createElement('meta');charset.setAttribute('charset','utf-8');
 doc.head.prepend(charset,policy,base);
 // 保留原稿的文档类型，表格和图片间距与单独打开时一致。
 return (doc.doctype?new XMLSerializer().serializeToString(doc.doctype):'')+doc.documentElement.outerHTML;
}
function pageNotes(d){
 const names=d.missing.map(x=>(x.name||'未命名资源')+'（'+x.reason+'）');
 return ['隔离预览，不运行脚本，也不连接外部网络。',d.blocked?`有 ${d.blocked} 项网上资源未载入。`:'',d.missing.length?`有 ${d.missing.length} 项配套资源未显示：${names.slice(0,4).join('、')}${names.length>4?' 等':''}。`:'',
  d.changed?`有 ${d.changed} 项配套资源在交付后更新过，这里显示的是现在的内容。`:'',d.cut?'网页较大，仅预览开头部分。':''].filter(Boolean).join('');
}
async function openPage(m,job,d){
 const alive=()=>session&&!m.closed&&(modal===m||parents.some(p=>p.modal===m)),held=vault;
 const box=$('modal').querySelector('.page-sheet'),urls=[];let frame=null;
 const cancel=m.end;
 m.end=()=>{m.closed=true;cancel?.();clearTimeout(m.timer);frame?.remove()};
 for(let n=0;n<d.parts.length;){
  const part=d.parts[n];
  if(typeof part.encoded==='string'){
   urls[n++]='data:'+part.mime+';base64,'+part.encoded;
   continue;
  }
  const blob=await askFile(job,{view:'pack',from:n});
  if(!alive()||held!==vault)return;
  let at=0;const first=n,pieces=[];
  while(n<d.parts.length&&(n===first||at+d.parts[n].size<=2097152)){
   const p=d.parts[n++];pieces.push(blob.slice(at,at+p.size,p.mime));at+=p.size;
  }
  if(at!==blob.size)throw Object.assign(Error('配套资源刚刚变化，请重新打开预览。'),{seen:true});
  for(let k=0;k<pieces.length;k+=6){
   urls.push(...await Promise.all(pieces.slice(k,k+6).map(dataURL)));
   if(!alive()||held!==vault)return;
  }
 }
 frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-same-origin');frame.referrerPolicy='no-referrer';frame.title='网页内容预览';frame.tabIndex=-1;
 const holder=box.querySelector('.page-sheet-in');
 const layout=async()=>{
  const doc=frame.contentDocument;if(!alive()||!doc?.documentElement)return;
  const room=box.clientWidth,root=doc.documentElement;
  // 未声明适配手机的网页，按桌面宽度排版后整体缩小，避免固定版式被挤坏。
  let w=d.viewport?room:Math.max(room,980);
  frame.style.width=w+'px';frame.style.height='800px';
  const wide=()=>Math.max(root.scrollWidth,doc.body?.scrollWidth||0);
  for(let n=0;n<3&&wide()>w;n++){w=Math.min(4000,wide());frame.style.width=w+'px'}
  // 去掉右侧空白，让内容在窄屏上尽量大。
  let used=w;
  if(!d.viewport||w>room){
   let right=0,left=w;const y=doc.defaultView,note=r=>{if(r.width&&r.height){right=Math.max(right,r.right);left=Math.min(left,r.left)}};
   const paint=e=>{const s=y.getComputedStyle(e);return s.backgroundImage!=='none'||!/^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor)||parseFloat(s.borderRightWidth)>0};
   let budget=4000;const walk=doc.createTreeWalker(doc.body||root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
   for(let n=walk.nextNode();n&&budget-->0;n=walk.nextNode()){
    if(n.nodeType===3){if(n.data.trim()){const g=doc.createRange();g.selectNodeContents(n);note(g.getBoundingClientRect())}}
    else if(/^(?:img|svg|hr|input|button|canvas)$/.test(n.localName)||paint(n))note(n.getBoundingClientRect());
   }
   if(budget>0&&right)used=Math.min(w,Math.ceil(right+Math.max(8,Math.min(left,40))));
  }
  const fit=Math.min(1,room/used);m.fit=fit;
  // 按视口高度排版的网页保留 800 的参考高度，其余按内容实测，不留空白。
  if(!/\d(?:[dsl]?vh|vmin|vmax)\b|height\s*:\s*100%/i.test(d.html))frame.style.height='0px';
  const s=m.big?1:fit;let h=Math.max(root.scrollHeight,doc.body?.scrollHeight||0);
  frame.style.height=Math.max(h,60)+'px';h=Math.min(30000,Math.max(root.scrollHeight,h,60));frame.style.height=h+'px';
  frame.style.transform=s===1?'':`scale(${s})`;holder.style.width=Math.floor(used*s)+'px';holder.style.height=Math.ceil(h*s)+'px';
  box.classList.toggle('wide',used*s>room+1);
  const b=$('modal').querySelector('[data-cmd=pageZoom]');if(b&&modal===m){b.hidden=fit>.995;b.textContent=m.big?'适合宽度':'原尺寸'}
 };
 holder.replaceChildren(frame);
 // 直接写入空白文档。不经过网址，沙箱和内容策略始终有效，也能保留原稿的排版模式。
 const doc=frame.contentDocument;doc.open();doc.write(isolatedPage(d,urls));doc.close();
 // Reveal the sandboxed document on its first layout. Image decoding
 // and font loading may change its dimensions, but never gate first paint.
 m.zoomPage=()=>{m.big=!m.big;layout()};m.layout=()=>{clearTimeout(m.timer);m.timer=setTimeout(layout,120)};
 await layout();
 if(!alive()||held!==vault)return;
 box.classList.remove('loading');
 const pending=[...doc.images].filter(i=>!i.complete);
 const fonts=doc.fonts?.status==='loading';
 if(pending.length||fonts){
  const settle=()=>{if(alive()&&held===vault){layout();m.shown=true}};
  const tasks=pending.map(i=>i.decode?.().catch(()=>{}));
  if(fonts)tasks.push(doc.fonts.ready);
  Promise.allSettled(tasks).then(settle);
  // Only a readiness hint. A broken asset must never hide a finished page.
  m.timer=setTimeout(()=>{if(alive()&&!m.shown)settle()},1500);
 }else m.shown=true;
}
addEventListener('resize',()=>modal?.layout?.());
async function preview(key){
 const parent=modal,job=fileJob(key),file=job.file,rev=revision;
 if(file.image)return gallery(key);
 if(!file.preview)return notify('这种文件请下载后打开。');
 if(file.preview==='html'){
  const ctl=new AbortController();
  job.stop=ctl.signal;
  openModal('preview',file.name,'<p class="sub page-note" role="status">正在读取网页…</p><div class="page-sheet loading"><div class="page-sheet-in"></div></div>',
   btn('pageZoom','原尺寸','secondary')+(!inspection()&&!chat()?.closed&&quotable(file)?btn('quoteFile','引用','secondary',file.id):'')+btn('download','下载原件','primary',file.id));
  const m=modal;
  if(!m||m===parent)return;
  m.file=key;m.stamp=[fileOwner(key),fileOwner(key)?.of].includes(record)?record?.stamp:null;m.end=()=>ctl.abort();
  $('modal').classList.add('page');$('modal').querySelector('[data-cmd=pageZoom]').hidden=true;
  try{
   const d=await askFile(job,{view:'html',inlineAssets:true});
   if(ctl.signal.aborted||modal!==m||!session||!online||rev!==revision)return;
   $('modal').querySelector('.page-note').textContent=pageNotes(d);
   return await openPage(m,job,d);
  }catch(e){
   if(ctl.signal.aborted||modal!==m)return;
   closeModal(true);throw e;
  }
 }
 const d=await askFile(job,{view:file.preview==='pages'?'pages':'text'});
 if(parent!==modal||!session||rev!==revision)return;
 let html='';
 if(file.preview==='pages')html=`<div class="pdf" style="--ratio:${Number(d.ratio)||1.414}">${Array.from({length:Math.min(d.pages,3000)},(_,n)=>`<figure data-page="${n}"><span>第 ${n+1} 页</span></figure>`).join('')}</div>`;
 else if(file.preview==='csv')html='<div class="tablebox"><table>'+d.text.split(/\r?\n/).slice(0,100).map(row=>'<tr>'+row.split(',').slice(0,20).map(cell=>'<td>'+esc(cell)+'</td>').join('')+'</tr>').join('')+'</table></div><small>简略预览前 100 行，按逗号分列。</small>';
 else if(file.preview==='markdown')html=rich(d.text.slice(0,50000));
 else html=`<pre class="note">${esc(d.text.slice(0,50000))}</pre>`;
 if(d.cut||d.text?.length>50000)html+='<small>内容较长，仅预览开头部分。</small>';
 openModal('preview',file.name,html,(file.preview==='pages'?`<span class="purpose" id="pageAt">共 ${d.pages} 页</span>`+btn('pdfZoom','放大','secondary'):'')+
  (!inspection()&&!chat()?.closed&&quotable(file)?btn('quoteFile','引用','secondary',file.id):'')+btn('download','下载原件','primary',file.id));
 modal.file=key;modal.stamp=[fileOwner(key),fileOwner(key)?.of].includes(record)?record?.stamp:null;
 if(file.preview==='pages')openPages(modal,job,d);
}
// PDF 只读取看到的页，由家中电脑转成图片。离开视野较远的页及时释放，适合手机查看大文件。
function openPages(m,job,d){
 const box=$('modal').querySelector('.inside'),nodes=[...box.querySelectorAll('[data-page]')],want=new Set(),ready=new Map();
 const width=()=>m.big?2400:Math.min(1600,innerWidth*devicePixelRatio)>1000?1600:900;
 const alive=()=>session&&(modal===m||parents.some(p=>p.modal===m));
 let busy=false;
 const drop=n=>{const v=ready.get(n);if(v){URL.revokeObjectURL(v.url);ready.delete(n);nodes[n].querySelector('img')?.remove()}};
 async function work(){
  if(busy)return;busy=true;
  try{
   while(want.size&&alive()){
    const mid=m.page||0,n=[...want].sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid))[0],w=width();want.delete(n);
    if(ready.get(n)?.w===w)continue;
    nodes[n].classList.remove('failed');
    try{
     const url=URL.createObjectURL(await askFile(job,{view:'page',page:n,width:w})),img=new Image();
     img.alt='第 '+(n+1)+' 页';img.src=url;
     try{await img.decode()}catch{URL.revokeObjectURL(url);throw Error()}
     if(!alive()||m.closed){URL.revokeObjectURL(url);return}
     drop(n);ready.set(n,{url,w});nodes[n].style.setProperty('--ratio',img.naturalHeight/img.naturalWidth);nodes[n].append(img);
     while(ready.size>14)drop([...ready.keys()].sort((a,b)=>Math.abs(b-(m.page||0))-Math.abs(a-(m.page||0)))[0]);
    }catch(e){
     if(!alive())return;
     if(['access','denied','expired'].includes(e.code)){invalidate(e);return}
     nodes[n].classList.add('failed');nodes[n].querySelector('span').textContent='第 '+(n+1)+' 页未能载入，点此重试';
    }
   }
  }finally{busy=false}
 }
 const near=new IntersectionObserver(list=>{for(const e of list){const n=+e.target.dataset.page;if(e.isIntersecting)want.add(n);else want.delete(n)}work()},{root:box,rootMargin:'60% 0px'});
 const seen=()=>{
  const top=box.getBoundingClientRect(),y=top.top+top.height/3,n=nodes.findIndex(x=>x.getBoundingClientRect().bottom>=y);
  if(n>=0&&n!==m.page){m.page=n;if($('pageAt'))$('pageAt').textContent=`第 ${n+1} / ${d.pages} 页`}
 };
 for(const n of nodes)near.observe(n);
 box.addEventListener('scroll',seen,{passive:true});
 box.addEventListener('click',e=>{const f=e.target.closest('figure.failed');if(f){want.add(+f.dataset.page);work()}});
 m.end=()=>{m.closed=true;near.disconnect();want.clear();for(const n of [...ready.keys()])drop(n)};
 m.zoomPages=()=>{
  m.big=!m.big;const at=m.page||0,b=$('modal').querySelector('[data-cmd=pdfZoom]');b.textContent=m.big?'缩小':'放大';
  box.querySelector('.pdf').classList.toggle('big',m.big);nodes[at].scrollIntoView({block:'start'});
  box.scrollLeft=(box.scrollWidth-box.clientWidth)/2;for(const n of ready.keys())want.add(n);work();
 };
 seen();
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
 const d=$('modal'),{i,pin,zoom,pics}=modal,split=pin!=null,n=pics.length,canPick=modal.task&&record?.pending&&!replyBlocked(record)&&record.q&&!parents.length;
 const panel=k=>`<figure class="exhibit ${k===i?'live':''}"><button class="artwork" data-cmd="${split?'single':'zoom'}" data-id="${k}" aria-label="查看${esc(pics[k].name)}"><img draggable="false" src="${pics[k].url}" alt="${esc(pics[k].name)}"></button>${split?`<figcaption class="ellipsis">${esc(pics[k].name)}</figcaption>`:''}</figure>`;
 d.className='modal-view';
 d.innerHTML=`<div class="gallery ${split?'paired':''} ${zoom?'zoomed':''}">
 <div class="view-top"><h2 class="ellipsis" id="modalTitle">${split?'双图对比':esc(pics[i].name)}</h2>
 ${n>1?btn('compare',icon('compare',17)+(split?'单图查看':'双图对比'),''):''}
 ${split?'':ic('zoom',zoom?'minus':'zoom',zoom?'缩小':'放大','',21)}${ic('close','close','关闭大图','',22)}</div>
 <div class="stage">${n>1?ic('prev','left','上一张','prev',24):''}<div class="artboard" id="artboard">${split?panel(pin):''}${panel(i)}</div>${n>1?ic('next','right','下一张','next',24):''}</div>
 <div class="view-bottom"><div class="thumbs">${pics.map((f,k)=>`<button data-cmd="thumb" data-id="${k}" aria-label="${esc(f.name)}" aria-pressed="${k===i}" class="${k===pin?'fixed':''}">${objects.get(f.id)?.url?`<img src="${objects.get(f.id).url}" alt="">`:''}${k+1}</button>`).join('')}</div>
 ${pics[i].copy?'<small class="copy-note">当时的预览副本，不是原件</small>':''}${btn('download',pics[i].copy?'下载副本':'下载原图',canPick||parents.length?'secondary':'primary',pics[i].id)}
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
// 从列表进入时，题目、附件、预览和发送始终沿用该行的目标，不借用聊天编辑器的目标。
const replyItem=()=>inspection()?.record||record;
const replyContext=()=>inspection()?.ctx||context();
function decide(){
 const v=replyItem(),q=v?.q;
 if(!v?.pending||!q||replyBlocked(v))return;
 if(nativePending(v)){
  openModal('decision','原生请求 · #'+v.number,
   `<p class="draft-reason">${esc(v.native?v.replyReason:nativeHint)}</p><div class="wire-original"><strong>关联事项原文</strong><div>${esc(spoken(q.text,{refs:q.refs,files:v.files}))}</div></div>`,btn('close','返回'));
  modal.stamp=v.stamp;return;
 }
 const ui=answerMarkup(v,false);
 openModal('decision',(v.review?.title||'回复事项')+' · #'+v.number,ui.body,ui.foot);
 if(ui.steps)$('modalTitle').insertAdjacentHTML('afterend',ui.steps);
 $('modal').classList.toggle('short',q.questions.length<2&&!v.files.length&&ui.short);
 bindAnswer(v,$('modal'),false);
 hydrate();
}
// 背景里的文件就地显示。选项、题目里的，以及长背景收起的，集中列出并标明出处。
function asked(v,context){
 const q=v.q,where=new Map((q.linked||[]).map(x=>[x.n,x.where]));
 const rows=(q.refs||[]).map((r,n)=>context.includes('\ue010'+n+'\ue011')||!q.linked?'':`<div class="q-file"><small>${esc(where.get(n)||'背景')}</small>${rich('\ue010'+n+'\ue011',v,q.refs)}</div>`).join('');
 return rows?`<div class="q-files"><strong>题目提到的文件</strong>${rows}</div>`:'';
}
const unasked=v=>v.q?.linked?{...v,files:v.files.filter(f=>!v.q.refs.some(r=>r.id===f.id&&f.inline))}:v;
const cardForm=()=>$('decision')?._answer;
const currentForm=m=>m?.inline?!!m.root.isConnected&&cardForm()===m:!!m&&modal===m;
const answerRecord=m=>m.inline?record:replyItem();
function answerMarkup(v,inline){
 const q=v.q,prefix=inline?'case-':'';
 const n=q.questions.length,picks=decisions.get(v.stamp)||{answers:q.questions.map(()=>({picks:[],text:''})),note:''};
 const plan=v.review,reason=v.replyReason;
 const extra=j=>!reason&&plan?.plans[j]?.manual?
  Object.entries({approve:'批准本次业务请求',reject:'拒绝本次业务请求',reply:'仅反馈意见'}).map(([value,label])=>`<label class="choice"><input type="radio" name="${prefix}decision${j}" value="${value}" ${picks.decisions?.[j]===value?'checked':''}><span>${label}</span></label>`).join(''):'';
 const summary=compactQuestion(q);
 const changed=summary!==q.text.trim()&&!(n===1&&q.text.trim()===q.questions[0].title);
 const contextText=!inline&&summary.length>210&&n?summary.slice(0,190).replace(/\ue010\d*$/,'')+'…':summary;
 const context=`<div class="preamble">${contextText?rich(contextText,v,q.refs):''}${changed||contextText!==summary?`<details><summary>查看原文</summary><div class="original">${esc(spoken(q.text,{refs:q.refs,files:v.files}))}</div></details>`:''}</div>`;
 const panel=inspection();
 const moved=v.askedIn?`<p class="asked-in">这道题由会话「${esc(v.askedIn.title)}」提出，答复会发到那里。</p>`:'';
 const masks=q.masked&&!reason?'<p class="asked-in">'+(q.refs?.some(r=>r.id||r.browse)?'本机路径已遮住，文件可直接预览或下载。':'本机路径已遮住，不影响答复。')+'所选选项会按原文交给助手。</p>':'';
 const caution=!reason&&plan?.type==='approval'?'<p class="answer-caution">助手可能按你的决定处理这项业务。此答复不授予系统权限。</p>':'';
 const shown=asked(v,contextText);
 const fields=`${reason?`<p class="draft-reason">${esc(reason)}</p>`:''}${moved}${masks}${context}${shown}${caution}
 ${q.questions.map((x,j)=>`<fieldset id="${prefix}quiz${j}"><legend>${n>1?`<span class="qindex">${j+1}</span>`:''}${esc(x.title)} <small>${x.options.length?(x.multi?'多选':'单选'):plan?.plans[j].manual?'单选':'文字回复'}</small></legend>
 ${extra(j)}${x.options.map((o,k)=>`<label class="choice"><input type="${x.multi?'checkbox':'radio'}" name="${prefix}q${j}" value="${k}" ${picks.answers[j].picks.includes(k)?'checked':''}><span>${esc(o.label)}${o.recommended&&plan?.plans[j].type!=='approval'?'<em>建议</em>':''}${o.detail?`<small>${esc(o.detail)}</small>`:''}</span></label>`).join('')}
 <textarea rows="1" data-slot="${j}" class="feedback" maxlength="1500" aria-label="第 ${j+1} 项文字答复" placeholder="${plan?.plans[j].type==='approval'?'补充说明（选填）':x.options.length?'补充意见，或直接写下答复':'填写答复'}">${esc(picks.answers[j].text)}</textarea></fieldset>`).join('')}
 ${n===1?'':`${n?'':extra(0)}<label class="input-label" for="${prefix}opinion">${n?'整体补充（选填）':plan?.plans[0].manual?'补充说明（选填）':'你的答复'}</label>
 <textarea rows="${n?1:3}" class="feedback" id="${prefix}opinion" maxlength="2000" placeholder="写下你的意见">${esc(picks.note)}</textarea>`}`;
 const steps=n>1?`<nav class="steps" aria-label="跳转问题">${q.questions.map((_,j)=>`<button data-cmd="jump" data-id="${j}" aria-label="第 ${j+1} 题">${j+1}</button>`).join('')}<span id="${prefix}answered" aria-live="polite"></span></nav>`:'';
 const route=answerRoute(v,inline);
 const action=v.retryable?'retryReply':reason?'copyAnswer':'sendReply';
 const label=v.retryable?'重新核对':reason?'复制草稿':inline?'回复问题':'确认发送';
 const hint=v.retryable?'原题待核对':reason?'仅整理草稿':'发给'+route.name;
 const submit=btn(action,label,'primary answer-submit','',!v.retryable);
 const foot=inline?btn('details','查看详情','secondary')+submit:
  `<span class="purpose answer-target" title="${esc(route.name+' / '+route.title)}">${esc(hint)}</span>`+submit;
 const body=inline?fields:`${panel?.office?inspectionBody(panel,v,true):''}${fields}${fileList(unasked(v),true)}`;
 return {body,steps,foot,short:summary.length<150};
}
function bindAnswer(v,root,inline){
 const m=inline?(root._answer={type:'decision'}):modal;
 const button=root.querySelector('.answer-submit');
 Object.assign(m,{inline,root,button,route:answerRoute(v,inline),stamp:v.stamp,action:button.dataset.cmd,label:button.textContent});
 for(const t of root.querySelectorAll('.feedback')){t.autocomplete='off';growReply(t)}
 captureDecision(m);
 if(recoverAnswers&&!m.draft&&!v.delivery)void recoverAnswer(m);
}
function growReply(t){
 if(!t?.matches('textarea.feedback'))return;
 t.style.height='auto';t.style.height=(t.scrollHeight+2)+'px';
}
const asksForText=label=>/^(?:其他|其它|另填|others?\b)/iu.test(label.trim());
const answerText=t=>/[^\s\u200b-\u200f\u2060\ufeff]/u.test(t);
function jump(j,m=modal){
 const field=m?.root?.querySelector('fieldset[id="'+(m.inline?'case-':'')+'quiz'+j+'"]');
 if(!field)return;
 const wrap=field.closest('.answer-scroll,.inside');
 field.querySelector('input:checked,input,textarea')?.focus({preventScroll:true});
 if(wrap)wrap.scrollTop+=field.getBoundingClientRect().top-wrap.getBoundingClientRect().top-10;
}
// Reload recovery is limited to this authenticated tab. Never write answer text,
// proofs, keys, files, server capabilities or send requests to browser storage.
// The per-version binding is obtained anew from the authorized item read.
let recoverAnswers=false;
const answerCache='answer-draft/199/',cacheWrites=new Map();
function forgetAnswer(item){
 cacheWrites.delete(item);
 try{sessionStorage.removeItem(answerCache+item)}catch{}
}
function clearAnswerCache(keep){
 if(!keep)recoverAnswers=false;
 for(const item of cacheWrites.keys())if(!keep?.has(item))cacheWrites.delete(item);
 try{for(const key of Object.keys(sessionStorage))if(key.startsWith(answerCache)){
  const item=key.slice(answerCache.length);
  if(!keep?.has(item))sessionStorage.removeItem(key);
 }}catch{}
}
async function answerCrypto(route,iv){
 const utf=new TextEncoder();
 const secret=await crypto.subtle.digest('SHA-256',utf.encode('answer-cache/v1/'+route.binding));
 const key=await crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt','decrypt']);
 const additionalData=utf.encode(JSON.stringify([view,route.epoch,route.bot,route.chat,route.item,route.stamp]));
 return {key,params:{name:'AES-GCM',iv,additionalData}};
}
async function saveAnswer(m,value){
 const r=m.route,item=r.item,tag=Symbol();
 forgetAnswer(item);
 if(!m.draft||!r.binding||m.reply||m.blocked||!crypto.subtle)return;
 cacheWrites.set(item,tag);
 try{
  const input=new TextEncoder().encode(JSON.stringify(value));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const {key,params}=await answerCrypto(r,iv);
  const data=new Uint8Array(await crypto.subtle.encrypt(params,key,input));
  if(cacheWrites.get(item)!==tag||!session||epoch!==r.epoch)return;
  const binary=Array.from(data,n=>String.fromCharCode(n)).join('');
  sessionStorage.setItem(answerCache+item,btoa(String.fromCharCode(...iv)+binary));
 }catch{
  // A browser may disallow session storage. The in-memory draft remains intact.
 }finally{if(cacheWrites.get(item)===tag)cacheWrites.delete(item)}
}
async function recoverAnswer(m){
 const r=m.route,slot=answerCache+r.item;
 if(!r.binding||!crypto.subtle||cacheWrites.has(r.item))return;
 let encoded;
 try{
  encoded=sessionStorage.getItem(slot);if(!encoded)return;
  if(encoded.length>120000)throw Error();
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const {key,params}=await answerCrypto(r,bytes.slice(0,12));
  const data=await crypto.subtle.decrypt(params,key,bytes.slice(12));
  const saved=JSON.parse(new TextDecoder().decode(data));
  if(!session||!online||!currentForm(m)||!sameAnswerRoute(m,answerRecord(m))||m.touched||m.draft||
     m.preparing||m.reply||m.blocked||sessionStorage.getItem(slot)!==encoded)return;
  const d=m.root,prefix=m.inline?'case-':'';
  saved.answers.forEach((a,j)=>{
   for(const el of d.querySelectorAll('input[name="'+prefix+'q'+j+'"]'))el.checked=a.picks.includes(Number(el.value));
   d.querySelector('[data-slot="'+j+'"]').value=a.text;
  });
  saved.decisions.forEach((choice,j)=>{
   for(const el of d.querySelectorAll('input[name="'+prefix+'decision'+j+'"]'))el.checked=choice===el.value;
  });
  const note=d.querySelector('#'+prefix+'opinion');if(note)note.value=saved.note;
  for(const t of d.querySelectorAll('.feedback'))growReply(t);
  captureDecision(m);
 }catch{
  try{if(encoded&&sessionStorage.getItem(slot)===encoded)forgetAnswer(r.item)}catch{}
 }
}
function captureDecision(m=modal,editedByUser=false){
 if(!m?.button||!currentForm(m))return;
 const v=answerRecord(m),d=m.root,prefix=m.inline?'case-':'';
 if(!v?.q||v.stamp!==m.stamp)return;
 const answers=v.q.questions.map((x,j)=>({picks:[...d.querySelectorAll('input[name="'+prefix+'q'+j+'"]:checked')].map(i=>Number(i.value)),text:d.querySelector('[data-slot="'+j+'"]').value}));
 const choices=v.review?.plans.map((plan,j)=>plan.manual?d.querySelector('input[name="'+prefix+'decision'+j+'"]:checked')?.value||null:null)||[];
 const note=d.querySelector('#'+prefix+'opinion')?.value||'',value={answers,note,decisions:choices};
  // Keep only edited drafts. The same item can also be edited from the office.
 const edited=note||answers.some(a=>a.text||a.picks.length)||choices.some(Boolean);
 if(edited)decisions.set(v.stamp,{...value,scope:m.inline?context():replyContext()});
 else decisions.delete(v.stamp);
 m.draft=decisions.get(v.stamp);
 if(editedByUser){m.touched=true;void saveAnswer(m,value)}
 const done=answers.map((a,j)=>{
  const opts=v.q.questions[j].options,plan=v.review?.plans[j],choice=choices[j],text=answerText(a.text);
  const valid=a.picks.every(k=>Number.isInteger(k)&&opts[k]&&(!asksForText(opts[k].label)||text));
  const manual=!v.replyReason&&plan?.manual,required=!v.replyReason&&plan?.type==='approval';
  const effects=a.picks.map(k=>plan?.effects[k]);
  const ok=valid&&(manual?['approve','reject'].includes(choice)||choice==='reply'&&text:
   required?a.picks.length>0&&!(effects.includes('approve')&&effects.includes('reject')):!!a.picks.length||text);
  const step=d.querySelector('[data-cmd="jump"][data-id="'+j+'"]');
  if(step){step.classList.toggle('ready',ok);step.setAttribute('aria-label','第 '+(j+1)+' 题，'+(ok?'已答':'未答'))}
  const field=d.querySelector('[data-slot="'+j+'"]');
  if(opts.some(o=>asksForText(o.label))){
   field.dataset.initialHint??=field.placeholder;
   const needs=a.picks.some(k=>opts[k]&&asksForText(opts[k].label));
   field.placeholder=needs?'请填写其他选项的具体内容':field.dataset.initialHint;
   field.setAttribute('aria-required',String(needs));
  }
  return ok;
 });
 const stat=d.querySelector('#'+prefix+'answered');
 if(stat){
  const label=done.filter(Boolean).length+'/'+done.length+' 已答';
  if(stat.textContent!==label)stat.textContent=label;
 }
 const manual=!v.replyReason&&v.review?.plans[0]?.manual;
 m.complete=answers.length?done.every(Boolean):manual?['approve','reject'].includes(choices[0])||choices[0]==='reply'&&answerText(note):answerText(note);
 m.button.disabled=!!(m.blocked||m.preparing||m.sending||m.reply||m.action!=='retryReply'&&!m.complete);
 return value;
}
// Freeze the visible target and current answer for exactly one trusted click.
function answerRoute(v,inline){
 const {bot:key,chat:channel,item,epoch}=inline?context():replyContext(),panel=inline?null:inspection();
 const b=panel?.b||bot(),c=panel?.c||chat();
 return {bot:key,chat:channel,item,epoch,stamp:v.stamp,binding:v.answerBinding,
  name:b?.name,title:(v.askedIn||c)?.title,home:!!(v.askedIn||c)?.home,number:v.number};
}
function sameAnswerRoute(m,v){
 const r=m.route;
 return v?.pending&&v.key===r.item&&r.epoch===epoch&&r.binding&&r.name&&r.title&&
  !nativePending(v)&&!replyBlocked(v)&&JSON.stringify(answerRoute(v,m.inline))===JSON.stringify(r);
}
function answerBusy(m,busy,label=m.label){
 if(!currentForm(m))return;
 const d=m.root;
 if(busy&&!m.locked){
  m.locked=[...d.querySelectorAll('input:enabled,textarea:enabled,.steps button:enabled,.inside button:enabled,.answer-scroll button:enabled')];
  for(const el of m.locked)el.disabled=true;
 }else if(!busy&&m.locked){
  for(const el of m.locked)el.disabled=false;
  delete m.locked;
 }
 m.button.disabled=busy||!!m.blocked||m.action!=='retryReply'&&!m.complete;m.button.textContent=label;
 if(busy)m.button.setAttribute('aria-busy','true');else m.button.removeAttribute('aria-busy');
}
function stopAnswer(m,text='原题、附件或目标已变化，未发送。请重新打开事项。'){
 if(!currentForm(m)||m.blocked)return;
 m.blocked=true;m.preparing=m.sending=false;last=0;
 answerBusy(m,false,'不可发送');formNotice(text,m);
}
async function confirmAnswer(click){
 const m=click?.target.closest('#decision')?cardForm():modal;
 if(!m||m.inline&&(modal||switching||screen!=='chat'))return;
 const v=answerRecord(m);
 if(m?.type!=='decision'||!m.button||m.preparing||m.sending||m.reply||m.blocked||m.composing||
    !click?.isTrusted||click.type!=='click'||click.detail>1||click.target.closest('[data-cmd]')!==m.button||
    !m.button.isConnected||m.button.disabled||m.button.dataset.cmd!==m.action||document.hidden||parked)return;
 if(!sameAnswerRoute(m,v))return stopAnswer(m);
 if(weak||!navigator.onLine)return formNotice('恢复连接并核对前暂停发送，草稿已保留。',m);
 const {bot,chat,item,epoch,stamp,binding}=m.route,target={bot,chat,item,epoch,stamp};
 const answer=captureDecision(m),retry=m.action==='retryReply',copy=m.action==='copyAnswer';
 if(!answer||!retry&&!m.complete)return;
 const generation=gen,started=performance.now(),intent=copy?'copy-draft-v3':'send-answer-v3';
 const live=()=>currentForm(m)&&generation===gen&&session&&online;
 const resume=text=>{
  if(!live())return;
  m.preparing=false;answerBusy(m,false);formNotice(text,m);
 };
 m.interrupted=false;m.preparing=true;answerBusy(m,true,retry?'核对中…':copy?'整理中…':'发送中…');
 // Once the dialog closes or the page leaves the foreground, a delayed
 // preflight may no longer continue this click, even after a quick return.
 let d;
 const payload={...target,id:id()};
 try{
  human=click.isTrusted;
  d=retry?await api('item',target):await api('prepare',{...payload,...answer,intent,binding});
 }catch(e){
  if(!live())return;
  if(e.code==='stale')return stopAnswer(m);
  return resume((e.seen?e.message:'暂时无法核对。')+' 未发送，草稿已保留。');
 }
 if(!live())return;
 if(m.blocked||!sameAnswerRoute(m,answerRecord(m)))return stopAnswer(m);
 if(document.hidden||parked||weak||m.interrupted||m.inline&&(switching||modal||office&&!m.root.closest('#officeRoom'))||!navigator.onLine||performance.now()-started>=120000)
  return resume('确认已中断，未发送。草稿已保留。');
 if(JSON.stringify(captureDecision(m))!==JSON.stringify(answer))return resume('内容已变化，未发送。请重新确认。');
 if(retry){
  // A previously incomplete question is a read-only refresh, never an implicit send.
  if(!d.pending||d.key!==item||d.stamp!==stamp||!v.questionKey||d.questionKey!==v.questionKey||
     d.delivery!==v.delivery||d.missing!==v.missing||JSON.stringify(d.files)!==JSON.stringify(v.files))return stopAnswer(m);
  if(d.retryable)return resume(d.replyReason+' 草稿已保留。');
  if(m.inline){record=d;m.preparing=false;renderPanel(false,true);hydrate();return}
  const panel=inspection();
  if(panel)panel.record=d;else record=d;
  decide();if(modal?.type==='decision')modal.editor=m.editor;
  return;
 }
 const t=d.target;
 if(d.binding!==binding||t?.number!==v.number||t.bot!==m.route.name||t.chat!==m.route.title||!!t.home!==m.route.home)
  return stopAnswer(m);
 if(d.delivery){
  v.delivery=d.delivery;last=0;drawn='';
  const note=replyNotice(d.delivery);
  if(!note){if(m.inline)renderPanel();else closeModal();return sync(true,false)}
  return stopAnswer(m,note);
 }
 if(copy){
  if(d.canSend||d.confirmation||typeof d.text!=='string')return stopAnswer(m);
  try{await navigator.clipboard.writeText(d.text);return resume('草稿已复制，尚未发送。')}
  catch{
   if(!live())return;
   const box=document.createElement('textarea');box.className='feedback';box.readOnly=true;box.value=d.text;
   box.setAttribute('aria-label','可手动复制的草稿');
   m.root.querySelector('[aria-label="可手动复制的草稿"]')?.remove();
   m.root.querySelector('.inside,.answer-scroll').append(box);box.select();
   return resume('请手动复制所选草稿，尚未发送。');
  }
 }
 if(d.native)return stopAnswer(m,(d.reason||nativeHint)+' 未发送，草稿已保留。');
 if(!d.canSend||d.retryable||!d.confirmation||!d.text)return resume((d.reason||'暂时无法核对。')+' 未发送，草稿已保留。');
 if(!Number.isFinite(d.until)||dateNow()>=d.until)return resume('本次确认已过期，未发送。请重新确认。');
 // Neither a stored draft nor a receipt checker can reach this call.
 const packet={...payload,intent,binding,text:d.text,confirmation:d.confirmation,outcome:d.outcome};
 const job={payload,question:v.questionKey||stamp,until:d.until,state:'sending',due:dateNow()+4500,reads:0};
 replyJobs.set(item,job);
 m.preparing=false;m.sending=true;m.reply=job;
 let result={},failure='';
 try{
  human=click.isTrusted;
  result=await api('deliverReply',packet,true);
 }catch(e){
  if(e.seen&&['stale','native','recheck','preview','book','input','busy','offline','limit','closed','unbound'].includes(e.code)){
   failure=e.message+(e.message.includes('未发送')?' 草稿已保留。':' 未发送，草稿已保留。');
   if(['stale','native','closed','unbound'].includes(e.code))job.blocked=true;
  }
 }
 if(generation!==gen)return;
 settleReply(job,result||{},failure);
 if(job.state==='unknown'){job.due=0;pollReply()}
}
for(const kind of ['compositionstart','compositionend'])document.addEventListener(kind,e=>{
 const m=cardForm();
 if(!m||!m.root.contains(e.target))return;
 m.composing=kind==='compositionstart';captureDecision(m);
});
$('modal').addEventListener('compositionstart',()=>{if(modal?.type==='decision')modal.composing=true});
$('modal').addEventListener('compositionend',()=>{if(modal?.type==='decision')modal.composing=false});
// Only the operation coordinates are retained for read-only reconciliation.
const replyJobs=new Map();
// 临时断线时只记页面坐标和本次登录内的目标键，不保留已遮蔽的节点或正文。
function replyPosition(){
 const feed=$('feed'),editor=modal?.editor||parents.find(p=>p.modal.editor)?.modal.editor;
 return {screen,tab,botId,chatId,itemId,focus:navKey(inspection()?.opener),panel:$('case-scroll')?.scrollTop,
  y:screen==='chat'&&feed.scrollHeight-feed.clientHeight-feed.scrollTop<70?null:feed.scrollTop,
  range:editor&&[editor.start,editor.end,editor.direction]};
}
function restoreReplyPosition(){
 for(const job of replyJobs.values()){
  const p=job.position;delete job.position;
  if(!p||modal||p.screen!==screen||p.tab!==tab||p.botId!==botId||p.chatId!==chatId||p.itemId!==itemId)continue;
  if(p.y!==null)$('feed').scrollTop=p.y;
  if(p.panel&&$('case-scroll'))$('case-scroll').scrollTop=p.panel;
  if(p.range&&$('input')){$('input').focus({preventScroll:true});$('input').setSelectionRange(...p.range)}
  if(p.focus)[...$('feed').querySelectorAll('[data-cmd=inspect]')].find(n=>navKey(n)===p.focus)?.focus({preventScroll:true});
 }
}
function replyFor(v){
 const job=replyJobs.get(v?.key);
 return job&&job.question===(v?.questionKey||v?.stamp)?job:null;
}
function replyBlocked(v){
 const job=replyFor(v);
 return !!(v?.delivery||job&&job.state!=='failed');
}
function replyNotice(state){
 return ({sending:'正在发送…',unknown:'送达待核实，正在自动核对，请勿重复发送。',refused:'原会话拒收，未重发。',failed:'未发送，已保留答复。'})[state]||'';
}
function priorInfo(v){
 const job=replyFor(v);
 const note=!job&&v.delivery==='unknown'?'送达待核实，请勿重复发送。':replyNotice(job?.state||v.delivery);
 return note?`<p class="reason" role="status">${esc(note)}</p>`:'';
}
function formNotice(text,m=modal){
 if(!currentForm(m))return;
 const d=m.root,note=document.createElement('p');
 note.className='warning';note.setAttribute('role','alert');note.textContent=text;
 d.querySelector('.warning')?.remove();
 if(m.inline)d.querySelector('.decision').prepend(note);
 else d.insertBefore(note,d.querySelector('.modal-foot'));
}
function settleReply(job,d,error=''){
 const {payload}=job;
 if(!session||!online||payload.epoch!==epoch||replyJobs.get(payload.item)!==job||!['sending','unknown'].includes(job.state))return;
 const sent=d.verified===true||['accepted','queued'].includes(d.delivery);
 const state=sent?'accepted':d.delivery==='refused'?'refused':error?'failed':'unknown';
 const changed=job.state!==state;
 job.state=state;
 if(sent)job.receipt=d.delivery==='queued'&&!d.verified?'queued':'accepted';
 if(!changed&&!d.changed)return;
 // 只有发起这次操作的答题页能被该回执收起。
 const m=modal?.reply===job?modal:cardForm()?.reply===job?cardForm():null;
 if(m){
  if(sent){if(m.inline)renderPanel();else closeModal()}
  else if(changed){
   m.sending=false;
   if(state==='failed'){
    delete m.reply;
    if(job.blocked)stopAnswer(m,error);
    else{answerBusy(m,false);formNotice(error||replyNotice(state),m)}
   }else if(state==='refused')stopAnswer(m,replyNotice(state));
   else{answerBusy(m,true,'核对中…');formNotice(replyNotice(state),m)}
  }
 }
 if(sent){decisions.delete(payload.stamp);forgetAnswer(payload.item)}
 // 消息回执只影响这道题能否再发。待处理数、进度及消息完全使用正常的授权读取。
 last=0;drawn='';
 if(office)refreshOffice();
 if(!modal&&!post&&(office||screen==='tasks'||payload.chat===chatId))sync(true,false);
}
async function pollReply(){
 if(!session||!online||document.hidden||parked||post)return;
 // 发送响应特别慢时，也可从同一操作的只读回执先确认送达。两路以先取得的确定结果为准。
 const job=[...replyJobs.values()].find(x=>['sending','unknown'].includes(x.state)&&!x.checking&&x.due<=dateNow());
 if(!job)return;
 const started=gen;
 job.checking=true;
 try{
  const d=await api('checkAnswer',job.payload);
  if(started!==gen||job.state==='sending'&&!d.delivery&&!d.verified)return;
  // 查询可能比提交先到。确认凭证到期前不允许再次发送。
  const absent=d.delivery===null&&d.same&&!d.unavailable&&dateNow()>=job.until;
  settleReply(job,d,absent?'未查到投递记录。请重新核对后再发送。':'');
 }catch{
  // 登录失效、撤权、断线统一由 api 遮蔽。其余读取失败保留原编号，稍后再查。
 }finally{
  job.checking=false;
  job.due=started===gen?dateNow()+Math.min(30000,5000*++job.reads):0;
 }
}
function dismiss(){
 if(modal?.type==='directory')return closeDirectory();
 if(modal?.reply){closeModal();return sync(true,false)}
 if(modal?.sending||modal?.saving)return;
 closeModal(true);
}


async function run(cmd,k,target,activation){
 const b=bot(),m=modal;
 if(parked||!session&&cmd!=='login')return;
 if(session&&!online&&!['retry','logout'].includes(cmd))return;
 if(cmd==='office')return showOffice();
 if(cmd.startsWith('desk'))return deskAction(cmd,k,target,activation);
 if(office&&!target.closest('#modal,#officeRoom main')&&!['fold','group','workToggle','drawer','drawer-close'].includes(cmd)){leaveOffice();rail()}
 switch(cmd){
  case 'login':return authorize();
  case 'logout':{
   // Start with the old tab proof, then forget it immediately even if unreachable.
   const request=api('logout');changedLogin();lock('此窗口已退出。');
   const ended=gen;
   if(!await request.catch(()=>false)&&!session&&gen===ended)loginView('此窗口已退出。未能确认服务器注销，原登录最迟在原期限到期。');
   break;
  }
  case 'manage':return manage();
  case 'unselect':if(m?.type==='manage')for(const checkbox of $('modal').querySelectorAll('.botlist input'))checkbox.checked=false;break;
  case 'apply':return save();
  case 'drawer':drawer=true;rail();break;
  case 'drawer-close':drawer=false;pop='';rail();break;
  case 'fold':if(small.matches)drawer=false;else folded=!folded;pop='';rail();break;
  case 'workToggle':workFolded=!workFolded;rail();break;
  case 'workList':inbox('ongoing');break;
  case 'inspect':return inspectWork(target,k);
  case 'limited':return limitedItem(target.dataset.bot,k);
  case 'group':expandedBots.set(k,target.getAttribute('aria-expanded')!=='true');rail();break;
  case 'history':{
   const source=bots.find(v=>v.key===target.dataset.bot);if(source?.chats.some(c=>c.key===k))navigate(source,k);break;
  }
  case 'new':return startDraft();
  case 'inspectNew':
   if(!validRecovery(m))break;
   target.disabled=true;target.textContent='正在查询…';
   try{return await inspectNew(m.draft)}
   finally{target.disabled=false;target.textContent='查询发送结果'}

  case 'seeNew':
   if(validRecovery(m)&&m.destination&&bot().chats.some(c=>c.key===m.destination&&!c.home&&!c.closed))return navigate(bot(),m.destination);
   break;
  case 'resetNew':
   if(validRecovery(m)&&m.checked&&activation?.isTrusted){
    finishNew(m.owner,m.draft);closeModal();upNote(m.draft,'已保留草稿。请核对助手和模型，再决定是否发送。');updateSend();
   }
   break;
  case 'url':return inspectLink(k);
  case 'copyUrl':return copyAddress(k);
  case 'quote':return chooseQuote(k);
  case 'quoteFile':return chooseQuote(k,true);
  case 'unquote':delete draft().failedId;draft().quote=null;draft().nonce=null;chips();break;
  case 'pairPhotos':return gallery(k,true);
  case 'back':if(screen==='tasks'&&tasksFromNew&&b)return startDraft(b);navigate(b,chatId,itemId);break;
  case 'tasks':inbox();break;
  case 'collapseTasks':return collapseTasks(target,k);
  case 'tab':tab=k;remember();rail();topbar();paint(true);break;
  case 'origin':navigate(bots.find(x=>x.key===target.dataset.bot),target.dataset.chat,k);break;
  case 'related':case 'case-retry':return switchCase(k);
  case 'case-list':return openDirectory();
  case 'case-fold':
   if(m?.type==='directory'){if(m.fold.has(k))m.fold.delete(k);else m.fold.add(k);renderDirectory()}
   break;
  case 'case-locate':
   if(m?.type==='directory'){$('case-search').value='';m.fold.delete(caseState(record));renderDirectory(true)}
   break;
  case 'retry':return sync(true,false);
  case 'older':return loadOlder();
  case 'files':{
   if(post||!$('input'))return;
   resetPicker();
   picked=fileTarget(mobilePicker()||activation?.pointerType==='touch',true);
   picker.click();break;
  }
  case 'tune':$('tunePop')?closeTune():openTune();break;
  case 'setProvider':return loadNew(k);
  case 'reloadProviders':return loadNew(tuned()?.agent||'',true);
  case 'setModel':return setTune('model',k);
  case 'setEffort':return setTune('effort',k);
  case 'slash':return pickSlash(k);
  case 'clearYes':{
   const same=modal?.type==='command'&&modal.scope===JSON.stringify(context())&&!post&&!draft().files.length&&!draft().quote;
   closeModal();if(!same)return notify('对话或草稿已变化，请重新核对。');
   return command('clear','',true);
  }
  case 'remove':if(!post){
   const m=draft(),f=referenceCards.get(target.closest('.chip')?.querySelector('.up-ref'));
   const index=m.files.indexOf(f);if(index<0)break;
   const files=m.files.splice(index,1);
   if(screen==='chat')delete m.failedId;
   const label=upRef(fileOrder.get(f),f.name);
   removeAutoReference(m,f);
   dropDraft({files});m.nonce=null;upNote(m,'');chips();
   if(m.text.includes(label)){
    (m.retired??=new Set()).add(label);
    notify('附件已移除，正文中的'+label+'已保留，请核对。');
   }
  }break;
  case 'send':return send();
  case 'recoverSend':return recoverSend(k);
  case 'showSend':{
   const x=outbox.get(k);
   if(x&&here(x)&&x.m)openModal('outgoing','结果待核对','<p>请先核对原会话，不会自动补发。</p><p class="prose">'+esc(x.preview)+'</p>',btn('close','关闭'));
   break;
  }
  case 'querySend':return querySend(k);
  case 'retrySend':{
   const row=outbox.get(k);
   if(!row||!here(row)||row.phase!=='failed'||row.fresh||!row.m||post)return;
   return send(row);
  }
  case 'details':return details();
  case 'originHere':if(inspection())return returnToTask(inspection());closeModal();$('decision')?.scrollIntoView({block:'nearest'});return sync(true,false);
  case 'jump':return jump(+k,target.closest('#decision')?cardForm():modal);
  case 'listDir':return listDir(target,k);
  case 'dirMore':return listDir(target,k,true);
  case 'zipDir':return zipDir(k);
  case 'folder':return toggleFolder(target,k);
  case 'preview':return preview(k);
  case 'download':return download(k);
  case 'stopDownload':endTransfer();break;
  case 'pdfZoom':m?.zoomPages?.();break;
  case 'pageZoom':m?.zoomPage?.();break;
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
  case 'sendReply':case 'retryReply':case 'copyAnswer':return confirmAnswer(activation);
  case 'close':dismiss();break;
 }
}
const oneAtTime=new Set();
document.addEventListener('click',async e=>{
 $('toast').hidden=true;const button=e.target.closest('[data-cmd]');
 
 if(!button||button.closest('#case-scroll[inert]')||button.disabled||modal?.saving||post&&(sending?.fresh&&['history','group'].includes(button.dataset.cmd)||['new','tasks','inspect','limited','workList','origin','related','apply','quote','quoteFile','unquote','manage','retrySend','recoverSend'].includes(button.dataset.cmd)))return;
 const {cmd,id:k}=button.dataset,started=gen,form=modal;
 if(oneAtTime.has(cmd)||modal?.type==='decision'&&cmd!=='close'&&(modal.preparing||modal.sending||modal.reply||modal.blocked))return;
 if(['sendReply','copyAnswer','retryReply'].includes(cmd)&&(!e.isTrusted||e.detail>1||modal?.composing))return;
 const slow=['older','details','inspect','retry','pairPhotos','new','verify','apply','login','download','preview','view','pair'].includes(cmd);
 if(button.closest('#decision')&&button.classList.contains('answer-submit'))$('decision').querySelector('.warning')?.remove();
 else $('modal').querySelector('.warning')?.remove();
 if(slow){oneAtTime.add(cmd);button.disabled=true;button.setAttribute('aria-busy','true')}
 try{await run(cmd,k,button,e)}
 catch(err){
  if(started!==gen||['sendReply','copyAnswer','retryReply'].includes(cmd)&&form!==modal)return;
  const msg=errorText(err);
  if(modal){
   const node=document.createElement('p');node.className='warning';node.textContent=msg;
   $('modal').insertBefore(node,$('modal').querySelector('.modal-foot'));
  }else notify(msg);
  if(['stale','access','denied'].includes(err.code))invalidate(err);
 }finally{if(slow){oneAtTime.delete(cmd);button.disabled=false;button.removeAttribute('aria-busy')}}
});
document.addEventListener('input',e=>{
 if(e.target.id==='case-search')return renderDirectory();
 if(e.target.id==='input'){
  const m=draft();
  // Any edit starts an independent draft, even if the user later types
  // the very same text. Only the untouched original has a retry identity.
  if(screen==='chat'&&m.failedId&&e.target.value!==m.text)delete m.failedId;
  editedReferences(m,e.target);
  m.text=e.target.value;m.nonce=null;fitInput();updateSend();
 }else{
  const m=e.target.closest('#decision')?cardForm():e.target.closest('#modal')&&modal?.type==='decision'?modal:null;
  if(m?.button){
   growReply(e.target);if(!e.isComposing)revealInput();captureDecision(m,true);
  }
 }
});
// Mobile file choosers can background the page before delivering change.
// Keep the input outside the rebuilt composer. Only its original authorized
// draft can receive these File objects, and only after the resume check.
let picked=null,picker;
const mobilePicker=()=>small.matches||matchMedia('(pointer:coarse)').matches||navigator.userAgentData?.mobile===true;
function resetPicker(){
 // A late native result for an invalidated owner must not enter a new editor.
 releasePoint(picked);picked=null;picker?.remove();
 const input=picker=document.createElement('input');
 input.id='filepick';input.type='file';input.hidden=input.multiple=true;
 input.addEventListener('cancel',()=>{if(input===picker)resetPicker()});
 input.addEventListener('change',()=>{
  if(input!==picker)return;
  const files=Array.from(input.files);input.value='';
  if(!session||!files.length){resetPicker();return}
  if(!picked&&online&&$('input'))picked=fileTarget(mobilePicker(),true);
  if(picked){picked.files=files;acceptPicked()}
 });
 document.body.append(input);
}
function acceptPicked(){
 const p=picked;
 if(!p)return;
 if(!session||drafts.get(p.key)!==p.owner){resetPicker();return}
 if(!online||parked||document.hidden||!p.files)return;
 picked=null;resetPicker();
 void addFiles(p.files,p);
}
resetPicker();
function getSelectionForQuote(){
 const s=getSelection(),x=s?.anchorNode?.parentElement?.closest('[data-msg]'),y=s?.focusNode?.parentElement?.closest('[data-msg]');
 if(x&&x===y&&!s.isCollapsed)selection={key:x.dataset.msg,text:s.toString().trim().slice(0,1800)};
}
document.addEventListener('pointerdown',e=>{
 if(document.activeElement===$('input')&&e.target.closest('#attachments,.paperclip.plus,#send,#case-scroll [data-cmd=decide],#case-scroll [data-cmd=details],#case-scroll .answer-submit'))e.preventDefault();
 if(e.target.closest('[data-cmd=quote]')){getSelectionForQuote();e.preventDefault()}
 else selection=null;
});
document.addEventListener('selectionchange',getSelectionForQuote);
document.addEventListener('keydown',e=>{
 if(office&&!desk&&!modal){
  if(e.key==='Escape'){e.preventDefault();leaveOffice();rail();sync(true,false)}
  else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){leaveOffice();rail()}
  else return;
 }
 if(!session||!online||e.isComposing||e.keyCode===229)return;
 if(modal){if(modal.type==='gallery'&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}return}
 if(screen==='new'&&recipientKey(e))return;
 if(e.key==='Escape'){
  if(drawer||pop){if(!pop)drawer=false;pop='';rail()}
  else if(desk){e.preventDefault();dismissDesk()}
  else if(screen==='tasks')navigate(bot(),chatId,itemId);
 }else if(e.key==='Enter'&&e.target.id==='input'&&!e.shiftKey&&(!small.matches||e.ctrlKey||e.metaKey)){e.preventDefault();if(!weak&&!e.repeat&&!compositions.has(e.target))send()}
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
small.addEventListener('change',()=>{if(session&&online){drawer=false;pop='';rail();topbar();fitInput()}});
// 浏览器有两种软键盘行为，可能缩小布局视口，也可能只缩小 visualViewport。
function revealInput(){
 if(!modal&&cardForm()?.root.contains(document.activeElement)){
  requestAnimationFrame(()=>{
   const active=document.activeElement,root=cardForm()?.root,wrap=root?.querySelector('.answer-scroll');
   if(!wrap?.contains(active)||!active.matches('.feedback'))return;
   const r=active.getBoundingClientRect(),box=wrap.getBoundingClientRect();
   if(r.bottom>box.bottom-5)wrap.scrollTop+=r.bottom-box.bottom+5;
   else if(r.top<box.top+5)wrap.scrollTop+=r.top-box.top-5;
   const feed=$('feed'),edge=feed.getBoundingClientRect(),card=$('case-panel').getBoundingClientRect();
   if(card.bottom>edge.bottom)feed.scrollTop+=card.bottom-edge.bottom+3;
   else if(card.top<edge.top)feed.scrollTop+=card.top-edge.top-3;
  });
  return;
 }
 if(modal?.type!=='decision')return;
 requestAnimationFrame(()=>{
  const el=document.activeElement,wrap=$('modal').querySelector('.inside');
  if(!el?.matches('.feedback')||!wrap?.contains(el))return;
  const a=el.getBoundingClientRect(),box=wrap.getBoundingClientRect();
  if(a.height<box.height-8&&(a.bottom>box.bottom-6||a.top<box.top+6))el.scrollIntoView({block:'nearest',behavior:'instant'});
 });
}
// 软键盘有时缩小布局视口，有时只移动可视窗口，两者也可能分帧变化。
// fixed 已抵消文档滚动，额外补偿的是可视窗口相对布局视口的偏移。
let viewFrame=0;
function fitViewport(){
 viewFrame=0;
 const root=document.documentElement,shell=$('shell'),v=window.visualViewport;
 const unit=!v||!v.scale||Math.abs(v.scale-1)<.04;
 const height=Math.floor(unit&&v?.height>0?Math.min(v.height,innerHeight):innerHeight);
 if(height<1)return;
 const y=unit&&v?Math.max(0,Number.isFinite(v.offsetTop)?v.offsetTop:(v.pageTop||0)-scrollY):0;
 const update=(key,value)=>{if(root.style.getPropertyValue(key)!==value)root.style.setProperty(key,value)};
 update('--visible',height+'px');update('--view-top',y+'px');
 const css=getComputedStyle(shell);
 const safeHeight=height-(parseFloat(css.getPropertyValue('--safe-t'))||0)-(parseFloat(css.getPropertyValue('--safe-b'))||0);
 const space=safeHeight<=280?'low':safeHeight<=340?'short':safeHeight<=520?'compact':'normal';
 if(shell.dataset.space!==space)shell.dataset.space=space;
 const dialog=$('modal');
 if(modal&&unit&&innerHeight-height>70){
  dialog.style.bottom=Math.max(0,innerHeight-height-y)+'px';
  dialog.style.top=y+'px';
 }else{
  dialog.style.removeProperty('bottom');dialog.style.removeProperty('top');
 }
 positionRecipients();revealInput();
}
function queueViewport(){if(!viewFrame)viewFrame=requestAnimationFrame(fitViewport)}
for(const target of [window,window.visualViewport]){
 target?.addEventListener('resize',queueViewport,{passive:true});
 target?.addEventListener('scroll',queueViewport,{passive:true});
}
for(const kind of ['focusin','focusout','compositionend','visibilitychange'])document.addEventListener(kind,queueViewport);
document.addEventListener('focusin',e=>{if(e.target.id==='input')followCaret(e.target)});
$('modal').addEventListener('focusin',revealInput);
fitViewport();
// 即使本机进程已停止或浏览器刚从睡眠恢复，也不无限期保留先前画面。
// Keep layout, editor selection, dialogs and in-flight work intact. When the
// view has gone stale, mask private regions *in place* until the scope check.
// The placeholder belongs to that region; it never replaces shell or gate.
const coverStyle=document.createElement('style');
coverStyle.textContent=[
 'html #send[data-paused]:disabled{background:var(--line)!important;color:var(--ink)!important;opacity:1;transition:none!important;cursor:not-allowed}',
 'html #send[data-paused]:disabled svg{display:none}',
 'html #send[data-paused]:disabled::after{content:"";box-sizing:border-box;width:11px;height:15px;border-inline:4px solid currentColor;border-radius:1px}',
 'html[data-parked] body,html[data-parked] dialog,html[data-parked] dialog::backdrop,',
 'html[data-check] body>:not(#shell),html[data-check] dialog::backdrop,',
 'html[data-check] #shell>:not(main,#rail),html[data-check] :is(#rail,#bar,#feed,#dock)>*',
 '{opacity:0!important;pointer-events:none!important}',
 'html[data-parked]{background:var(--rail)}',
 'html[data-check] #shell{pointer-events:none!important}',
 'html[data-check] :is(#rail,#bar,#feed,#dock){color:transparent!important;text-shadow:none!important}',
 'html[data-check] #rail::after,html[data-check] #bar::after{content:"Orca";position:absolute;inset-inline-start:24px;color:var(--muted);font-weight:600;font-size:17px}',
 'html[data-check] #rail::after{top:22px}',
 'html[data-check] #bar{position:relative}',
 'html[data-check] #rail::before{content:"";position:absolute;inset:84px 16px auto;height:96px;opacity:.7;background:repeating-linear-gradient(to bottom,var(--line) 0 13px,transparent 13px 36px)}',
 'html[data-check] #bar::after{inset-inline-start:auto;content:"对话";left:50%;transform:translateX(-50%)}',
 'html[data-check] #feed{background:linear-gradient(var(--rail),var(--rail)) 10% 30%/52% 1.4em no-repeat,linear-gradient(var(--rail),var(--rail)) 10% 39%/40% 1.4em no-repeat,linear-gradient(var(--pale),var(--pale)) 90% 65%/38% 2.5em no-repeat}',
 '#linkHint{position:fixed;z-index:18;inset-block-start:calc(env(safe-area-inset-top,0px) + 14px);left:50%;transform:translateX(-50%);max-width:94vw;white-space:nowrap;border:1px solid var(--line);padding:5px 12px;pointer-events:none;background:var(--rail);color:var(--ink);border-radius:12px;font-size:13px}',
 'html[data-check] #shell::after{content:attr(data-hint);position:fixed;top:max(84px,12vh);left:50%;transform:translateX(-50%);border-radius:12px;background:var(--rail);padding:8px 16px;max-width:80%;color:var(--muted);font-size:14px}',
 '@media(max-width:760px){#linkHint{inset-block-start:calc(env(safe-area-inset-top,0px) + 38px);font-size:11px;line-height:16px;padding:0 8px;border:0}}',
 'html[data-check] #dock::after{content:"";position:absolute;inset:10px 14px;max-width:var(--wide);margin:auto;border:1px solid var(--line);border-radius:18px;background:linear-gradient(var(--rail),var(--rail)) 6% 20%/48% .85em no-repeat}'
].join('');
document.head.append(coverStyle);
const STALE=45000,boundaryKey='orca-login-change';
let parkedAt=0,needCheck=false,waking=null,boundary='',retryAt=0,readVersion=0,weak=false;
let gapPosition=null;
const linkHint=document.createElement('div');
linkHint.id='linkHint';linkHint.hidden=true;linkHint.setAttribute('role','status');
linkHint.textContent='网络暂不可用，已暂停发送';
document.body.append(linkHint);
function gap(on){
 if(weak===on)return;
 weak=on;linkHint.hidden=!on;
 if(session&&online&&$('input'))updateSend();
}
// The full disconnect path still tears down all private DOM. Only a position
// and an editor selection in the same login/permission scope may be restored.
function savePosition(){
 if(!online||office||modal||!$('input')||screen!=='chat')return;
 const t=$('input'),f=$('feed');
 gapPosition={view,epoch,botId,chatId,y:f.scrollHeight-f.clientHeight-f.scrollTop>3?f.scrollTop:null,
  range:t===document.activeElement&&[t.selectionStart,t.selectionEnd,t.selectionDirection]};
}
function restorePosition(){
 const p=gapPosition,t=$('input');gapPosition=null;
 if(!p||!t||office||modal||screen!=='chat'||p.view!==view||p.epoch!==epoch||p.botId!==botId||p.chatId!==chatId)return;
 if(p.y!==null){followHistory=false;$('feed').scrollTop=p.y}
 if(p.range){t.focus({preventScroll:true});t.setSelectionRange(...p.range)}
}
// Same-origin invalidation only. This carries no identity, grants no access
// and never refreshes lastService or the server deadline.
function readBoundary(){
 try{return localStorage.getItem(boundaryKey)||''}catch{return null}
}
function changedLogin(){
 try{localStorage.setItem(boundaryKey,id())}catch{}
 boundary=readBoundary();
}
function shield(on){
 parked=on;
 const root=document.documentElement;
 root.toggleAttribute('data-parked',on&&document.hidden);
 root.toggleAttribute('data-check',on&&!document.hidden);
 if(on&&!document.hidden)$('shell').dataset.hint=retryAt?'网络暂不可用，正在重连…':'正在核验，暂不能输入';
 else delete $('shell').dataset.hint;
}
function resetWake(){
 waking=null;parkedAt=retryAt=0;needCheck=weak=false;linkHint.hidden=true;
 shield(document.hidden);
}
function parkPage(cached=false){
 if(!session)return;
 if(!parked)parkedAt=dateNow();
 needCheck||=cached;
 shield(true);
 for(const f of [modal,cardForm()])if(f?.preparing)f.interrupted=true;
}
function revealPage(){
 if(document.hidden)return;
 parkedAt=0;needCheck=false;
 shield(false);
 if(session&&online){
  if(office)refreshOffice();
  acceptPicked();
 }
}
function localSession(){
 try{
  const scope=sessionStorage.getItem('pageScope');
  return proof===sessionStorage.getItem('tab')&&(!view||scope===view);
 }catch{return false}
}
function checkLocal(){
 if(!Number.isFinite(until)||dateNow()>=until){lock('本次会话已到期，请重新登录。');return false}
 if(!localSession()){lock('登录状态已变化，请重新登录。');return false}
 return true;
}
function transient(e){
 return !e.seen&&(e instanceof TypeError||e.name==='AbortError'||e.gateway)||
  e.code==='offline'||[502,503,504].includes(e.status);
}
function fresh(){
 const now=dateNow();
 return now>=lastService&&now-lastService<STALE&&
  (!parkedAt||now>=parkedAt&&now-parkedAt<STALE);
}
// A network hint is not an authorization failure. Keep the existing poll
// cadence, with a hard upper bound measured from the last successful read.
function briefGap(){
 if(!online||!view||!fresh()||needCheck||waking||!localSession()||!session||
    dateNow()>=until||boundary===null||boundary!==readBoundary())return false;
 gap(true);
 return true;
}
async function checkWake(){
 if(waking)return;
 const check=waking={gen,view,epoch,at:dateNow(),boundary:readBoundary()};
 const current=()=>waking===check&&check.gen===gen&&session&&online;
 const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),12000);
 try{
  // A single forced read, separate from the disconnected/rebuild path.
  const snap=await api('snapshot',{resume:true,...(office?{deskView:true}:{})},false,false,ctl.signal);
  if(!current()||!checkLocal())return;
  if(dateNow()<check.at||dateNow()-check.at>=STALE){
   needCheck=true;retryAt=dateNow();shield(true);return;
  }
  if(check.view!==view||snap.epoch!==check.epoch||epoch!==check.epoch||
     check.boundary!==readBoundary()||!Array.isArray(snap.bots))return conceal(true);
  const missing=bots.some(b=>{
   const live=snap.bots.find(v=>v.key===b.key);
   return !live||(!b.paused&&live.paused)||b.key===botId&&chatId&&
    !live.chats.some(c=>c.key===chatId&&(!c.closed||chat()?.closed));
  });
  if(missing)return conceal(true);
  if(!post&&!modal&&!activeFetch){
   adopt(snap);last=dateNow();rail();
  }
  if(modal&&!modal.sending&&!modal.preparing&&!modal.saving)await guardModal(true);
  if(!current()||!checkLocal())return;
  if(check.boundary!==readBoundary()||epoch!==check.epoch)return conceal(true);
  if(!loopback&&!navigator.onLine)throw Object.assign(Error(),{code:'offline'});
  boundary=check.boundary;retryAt=0;lastService=dateNow();gap(false);
  needCheck=false;parkedAt=dateNow();
  revealPage();
 }catch(e){
  if(!current())return;
  if((transient(e)||e.code==='halt')&&!parked&&!needCheck&&weak&&fresh())return;
  if(!retryAt&&(transient(e)||e.code==='halt')){
   // One bounded, read-only retry. Do not unmask or detach private DOM.
   retryAt=dateNow()+1500;shield(true);
  }else conceal(['access','denied','runtime','preferences'].includes(e.code));
 }finally{
  clearTimeout(timeout);
  if(waking===check)waking=null;
 }
}
function wakePage(force=false){
 if(force)needCheck=true;
 if(document.hidden)return;
 if(!session){revealPage();if(retryHello)void boot();return}
 if(!checkLocal())return;
 if(!online){
  revealPage();
  if(!activeFetch&&(loopback||navigator.onLine))void watch();
  return;
 }
 if(entry&&activeFetch){if(parked)shield(true);return}
 const available=loopback||navigator.onLine;
 if(needCheck||boundary===null||readBoundary()!==boundary||!view||!fresh()){
  parkPage(true);
  if(waking||retryAt&&dateNow()<retryAt)return;
  if(!available)return conceal();
  readVersion++;void checkWake();
  return;
 }
 if(!available)briefGap();
 if(parked)revealPage();
 // A real gap pauses new submissions until one read validates this view.
 // Bare focus, link-type and online events never cause extra healthy reads.
 if(weak&&available&&!waking)void checkWake();
}
function privacyWatch(){
 if(!session)return;
 const now=dateNow();
 if(now>=until)lock('本次会话已到期，请重新登录。');
 else if(parked&&retryAt&&!waking&&!document.hidden&&now>=retryAt)wakePage();
 else if(!parked&&!loopback&&online&&!document.hidden&&!fresh())wakePage(true);
 else if(!document.hidden&&!parked&&online&&!expiryWarned&&until-now<=300000&&
   (outbox.size||decisions.size||[...drafts.values()].some(d=>d.text||d.files.length))){
  expiryWarned=true;
  notify('登录将在 '+hour(until)+' 到期，请先另存未发内容和附件。');
 }
}
setInterval(privacyWatch,1000);
window.addEventListener('focus',()=>{
 if(parked||retryHello||session&&!online)wakePage();else privacyWatch();
});
window.addEventListener('storage',e=>{
 if(session&&(e.key===boundaryKey||e.key===null)&&readBoundary()!==boundary)wakePage(true);
});
window.addEventListener('offline',()=>{
 if(!loopback&&session&&online&&!briefGap())wakePage();
});
window.addEventListener('online',()=>wakePage());
const link=navigator.connection;
let linkType=link?.type;
link?.addEventListener?.('change',()=>{
 if(!link.type||link.type===linkType)return;
 linkType=link.type;
 if(session&&!loopback)wakePage();
});
// Block interaction with a shielded view, including focused editors and
// top-layer dialogs. Keep file-chooser change events for acceptPicked().
for(const kind of ['click','pointerdown','keydown','beforeinput','copy','cut','paste','drop','submit'])window.addEventListener(kind,e=>{
 if(parked){e.preventDefault();e.stopImmediatePropagation()}
},true);
for(const t of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(t,e=>{
 if(e.isTrusted){privacyWatch();human=true}
},{passive:true});

function invalidate(e){
 const panel=inspection();
 if(e.code==='stale'&&office&&panel?.office&&session&&online){
  if(panel.record)decisions.delete(panel.record.stamp);
  officePrefs.seen?.delete(panel.ctx.item);
  closeModal();last=0;notify('事项已变化，请从办公室重新打开核对。');return sync(true,false);
 }
 leaveOffice(true);
 switching=null;restoreEditor=false;
 if(!session||!online)return;
 const changed=e.code==='stale';
 const msg=changed?'事项已变化，请核对最新内容。':e.code==='access'||e.code==='denied'?'权限或会话已变化，请重新查看。':'内容已变化，请刷新。';
 if(!changed){weekly.clear();forgetDrafts();post=false;bots=[];epoch=0}
 if(record)decisions.delete(record.stamp);
 revision++;thread=record=null;drawn='';last=0;closeModal();if(changed)leavePhotos();else clearFiles();
 for(const id of ['feed','rail','bar','dock'])$(id).replaceChildren();
 notify(msg);sync(true,true);
}
async function guardModal(checked=false){
 const m=modal;
 if(!m||m.preparing||m.sending||m.saving)return;
 if(m.type==='directory')return checked?undefined:sync(true,false);
 if(m.reply?.state==='unknown')return;
 const panel=inspection();
 if(m.type==='details'&&panel&&m.stamp)return details(panel,true);
 const version=revision;
 const relevant=[m,...parents.map(p=>p.modal)].find(x=>x.stamp);
 try{
  if(relevant){
   const current=panel?.record||record;
   const d=await api('guard',{...(panel?.ctx||context()),stamp:relevant.stamp});
   if(!session||m!==modal||m.preparing||m.sending||version!==revision)return;
   if(d.pending!==current?.pending||JSON.stringify(d.files)!==JSON.stringify(current.files.map(f=>f.id)))throw {code:'stale'};
  }else if(m.type==='gallery'||m.type==='preview'){
   const x=await api('chat',context());
   if(!session||m!==modal||m.sending||version!==revision)return;
   const keys=new Set(x.entries.flatMap(y=>(y.files||[]).map(f=>f.id)));
   if(!(m.pics||[{id:m.file}]).every(f=>keys.has(f.id)))throw {code:'access'};
  }else if(!checked){
   const h=await api('hello');if(!h.active&&session)lock('登录已过期。');
  }
 }catch(e){
  if(!session||m!==modal||m.preparing||m.sending||version!==revision)return;
  if(checked&&transient(e))throw e;
  if(e.code==='stale'&&m.type==='decision'&&m.button)return stopAnswer(m);
  if(['stale','access','denied','runtime'].includes(e.code))invalidate(e);
 }
}
let timer;
async function watch(){
 clearTimeout(timer);privacyWatch();
 if(retryHello&&!session&&!document.hidden)await boot();
 else if(session&&!document.hidden&&!parked&&!post&&!activeFetch){
  if(online&&weak)wakePage();
  else if(!waking&&(online||loopback||navigator.onLine)){
   if(online)pollReply();
   if(!modal&&(!office||office.instance))await sync(!!office||dateNow()-last>=12000);
   else await guardModal();
  }
 }
 clearTimeout(timer);
 timer=setTimeout(watch,thread?.busy||thread?.receipts?.some(r=>['accepted','queued','timed_out'].includes(r.status))?2000:5500);
}

document.addEventListener('visibilitychange',()=>document.hidden?parkPage():wakePage());
window.addEventListener('pagehide',e=>{if(e.persisted)parkPage(true)});
window.addEventListener('pageshow',e=>{if(e.persisted)wakePage(true)});
boot().finally(()=>{clearTimeout(timer);timer=setTimeout(watch,3000)});

