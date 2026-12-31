// Synthetic data only. Counters include the full pointer sequence and delayed click.
(() => {
 window.beginAudit=()=>{
   window.audit={blur:0,out:0,refocus:0,events:[]};
 };
 window.positionCard=async(i,part='')=>{
   const strip=$('attachments'),row=strip.querySelectorAll('.chip')[i];
   if(strip.scrollWidth>strip.clientWidth)strip.scrollLeft=row.offsetLeft-strip.children[0].offsetLeft;
   await stable();
   const q=row.querySelector(part==='remove'?'[data-cmd=remove]':'.up-ref'+part);
   const box=q.getBoundingClientRect(),x=Math.floor(box.x+box.width/2),y=Math.floor(box.y+box.height/2);
   if(!q.contains(document.elementFromPoint(x,y)))throw Error('target covered '+[x,y,i,part]);
   return {x,y};
 };
 for(const event of ['blur','focusout','focusin','pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','mousedown','mouseup','click','compositionstart','compositionend']){
   document.addEventListener(event,e=>{
    const a=window.audit;if(!a)return;
    if(e.target.id==='input'){
     if(event==='blur')a.blur++;
     if(event==='focusout')a.out++;
     if(event==='focusin')a.refocus++;
    }
    if(e.target.id==='input'||e.target.closest?.('#attachments'))a.events.push([event,e.isTrusted,document.activeElement?.id||'',e.pointerType||'']);
   },true);
 }
 window.writeHere=async(text,a,b=a)=>{
   const t=$('input');
   if(document.activeElement!==t)t.focus({preventScroll:true});
   t.value=text;t.setSelectionRange(a,b,'backward');
   t.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
   await stable();
 };
 window.measure=()=>{
   const t=$('input'),q=geometry();
   return {...audit,focus:q.focus,selection:q.selection,scroll:q.scroll,max:t.scrollHeight-t.clientHeight,
     height:t.clientHeight,line:parseFloat(getComputedStyle(t).lineHeight),pad:parseFloat(getComputedStyle(t).paddingTop),
     vv:q.viewport,strip:q.strip,history:q.history,issues:q.issues,unchangedDraft:q.text,
     numbers:draft().files.map(f=>fileOrder.get(f)),text:t.value};
 };
})();
