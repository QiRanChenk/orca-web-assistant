// Offline, synthetic view fixtures. No real sign-in, records, attachments or network.
(() => {
 const vv=window.visualViewport;
 let height=innerHeight,offset=0,factor=1,extra=null;
 for(const [name,get]of Object.entries({height:()=>height,offsetTop:()=>offset,pageTop:()=>offset+scrollY,scale:()=>factor}))
   Object.defineProperty(vv,name,{configurable:true,get});
 const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 window.sim=async(h,y=0,scroll=0,zoom=1,kind='both')=>{
  height=h;offset=y;factor=zoom;
  if(scroll&&!extra){
   extra=document.createElement('span');
   extra.style.cssText='position:absolute;left:0;top:1290px;width:1px;height:1px;pointer-events:none';
   document.documentElement.append(extra);
  }
  if(extra)scrollTo(0,scroll);
  if(kind!=='scroll')vv.dispatchEvent(new Event('resize'));
  if(kind!=='resize')vv.dispatchEvent(new Event('scroll'));
  await frame();
  if(Math.abs(scrollY-scroll)>1)throw Error('document shift not applied '+scrollY);
 };
 window.stable=frame;
 window.drawFixture=async(fresh=false)=>{
  clearTimeout(timer);
  session=online=true;until=Date.now()+300000;lastService=Date.now();last=Date.now();
  $('gate').hidden=true;$('shell').hidden=false;
  screen=fresh?'new':'chat';botId='local';chatId=fresh?'':'synthetic';
  const entries=Array.from({length:14},(_,i)=>({me:i%2===0,key:'mock'+i,when:Date.now()-60000*(15-i),text:i%2?'收到。可以在消息框中连续输入中文，向左右滑动查看已选图片。':'请帮我核对附件，并查看最后一段的内容。',files:[]}));
  bots=[{key:botId,name:'演示助手',icon:'chief',items:[],chats:[{key:'synthetic',title:'测试长文件名和多行输入',at:Date.now()}]}];
  thread={entries};record=null;listReady='ready';drawer=false;
  const model={id:'one',label:'GPT-6.3-Astra',efforts:[{value:'xhigh',label:'很高'}]};
  window.catalog={got:Date.now(),fresh,context:{percent:88,used:8800,window:10000},agent:'codex',providers:[{id:'codex',label:'Codex',reason:''},{id:'claude',label:'Claude',reason:''}],models:[model,...Array.from({length:8},(_,i)=>({...model,id:'m'+i,label:'模型 '+i}))],model:'one',effort:'xhigh',commands:['clear','compact']};
  tunes.set(tuneHome(),window.catalog);
  rail();topbar();
  $('feed').innerHTML='<section class="thread chat-thread"><div id="chat-log">'+entries.map(entryMarkup).join('')+'</div></section>';
  compose();const feed=$('feed');feed.scrollTop=feed.scrollHeight;
  $('input').focus({preventScroll:true});await frame();
 };
 window.writeText=async(n,ime=false)=>{
  const t=$('input');
  t.value=Array.from({length:n},(_,i)=>'第'+(i+1)+'段，检查中文输入。').join('\n');
  t.setSelectionRange(t.value.length,t.value.length);
  t.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',isComposing:ime,data:'。'}));
  await frame();
 };
 window.putImages=async(n)=>{
  const files=[];const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=80;
  for(let j=0;j<n;j++){
   const i=draft().files.length+j+1;
   const draw=canvas.getContext('2d');draw.fillStyle=['#294055','#296a78','#574196','#204f99'][i%4];draw.fillRect(0,0,64,80);
   draw.font='bold 34px sans-serif';draw.fillStyle='#fff';draw.fillText(''+i,15,52);
   const file=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.72));
   files.push(new File([file],'mock_photo_'+i+'_'+'输入法及长文件名回归样本_'.repeat(6)+'.jpg',{type:'image/jpeg'}));
  }
  if(files.length)await addFiles(files);
  await frame();
 };
 window.geometry=()=>{
  const t=$('input'),f=$('feed'),a=$('attachments'),box=document.querySelector('.composer');
  const list=['#bar','#feed','#dock','.composer','#attachments','#up-note','#input','.paperclip','#tuneBtn','#send','#recipient','#tunePop','#slash','#recipient-list'];
  const rect=q=>{const e=document.querySelector(q);if(!e||!e.offsetHeight)return null;
   const {x,y,width:w,height:h}=e.getBoundingClientRect();
   return [x,y-offset,w,h].map(v=>Math.round(v*10)/10)};
  const data=Object.fromEntries(list.map(q=>[q,rect(q)]));
  const issues=[],card=data['.composer'];
  for(const [q,d]of Object.entries(data)){
   if(!d)continue;
   const [x,y,w,h]=d;
   if(y< -1||y+h>height+1||x< -1||x+w>innerWidth+1)issues.push(q+' outside');
   if(['#input','.paperclip','#tuneBtn','#send','#attachments','#up-note'].includes(q)&&(y<card[1]-.5||y+h>card[1]+card[3]+.5||x<card[0]-.5||x+w>card[0]+card[2]+.5))issues.push(q+' escaped');
  }
  if(!data['#feed']||f.clientHeight<34)issues.push('history');
  if(!data['#input']||!data['#send']||!data['#tuneBtn']||!data['.paperclip'])issues.push('missing control');
  if(t.clientHeight<24||t.scrollWidth>t.clientWidth+2)issues.push('editor');
  for(const key of ['#send','#tuneBtn','.paperclip']){
   const el=document.querySelector(key);if(!el)continue;
   const r=el.getBoundingClientRect();
   if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push(key+' covered');
   if(r.height<(innerWidth>760?34:35)||r.width<35)issues.push(key+' too small');
  }
  if(a.scrollHeight>a.clientHeight+1)issues.push('attachment clipped');
  return {viewport:[innerWidth,innerHeight,height,offset,scrollY],boxes:data,focus:document.activeElement?.id||'',issues,content:box.scrollHeight,frame:box.clientHeight,
   text:t.value===draft().text,selection:[t.selectionStart,t.selectionEnd],caretEnd:t.scrollHeight-t.clientHeight-t.scrollTop,scroll:t.scrollTop,
   files:draft().files.length,quote:!!draft().quote,strip:[a.clientWidth,a.scrollWidth,a.scrollLeft],history:[f.scrollTop,f.clientHeight,f.scrollHeight]};
 };
})();
