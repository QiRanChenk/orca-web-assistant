// One selection for the host's combined work and conversation window.
// No bus, persistent cache, chat keys, proofs or raw reports cross this edge.
function publicRow(row,note){
 const {number,title,when,state,minutes,parent,branch,done,total,pending,own,crew}=row;
 return {number,title,when,state,minutes,parent,branch,done,total,pending,own:!!own,crew:!!crew,
  note:note?.text?{text:note.text,at:note.at}:undefined};
}
export function workstation({current,onSelect,readWork}){
 let selected='',generation=0,controller,key='',last='';
 const notes=new Map();
 function person(){
  const {data,stopped}=current();
  if(!stopped&&!document.hidden&&!data?.hidden)return data?.people.find(p=>p.id===selected);
 }
 function publish(force=false){
  const p=person();if(!p)return;
  const {id,role,name,state,active,concurrent,pending,partial,paused,own}=p;
  const view={id,role,name,state,active,concurrent,pending,partial,paused,own,crew:p.crew.map(({title,state,agent,minutes,number})=>({title,state,agent,minutes,number})),
   work:p.work.map(r=>publicRow(r,notes.get(r.proof))),hold:p.hold.map(r=>publicRow(r))};
  const signature=JSON.stringify(view);
  if(force||last!==signature){last=signature;onSelect?.(id,view)}
 }
 function clear(){
  const open=!!selected;
  generation++;controller?.abort();controller=null;notes.clear();
  selected=last=key='';
  if(open)onSelect?.(null,null);
 }
 async function fetchNote(row,rev){
  if(!row?.proof||!readWork||!onSelect||!controller||notes.has(row.proof)||rev!==generation)return false;
  notes.set(row.proof,undefined);
  try{
   const value=await readWork(row,controller.signal);
   if(rev!==generation||!person()?.work.some(r=>r.proof===row.proof))return false;
   notes.set(row.proof,value);publish();return true;
  }catch{if(rev===generation)notes.delete(row.proof);return false}
 }
 function sync(force=false){
  if(!selected)return;
  const p=person();if(!p)return clear();
  const proofs=new Set(p.work.map(r=>r.proof).filter(Boolean));
  const next=JSON.stringify([p.id,...proofs]);
  if(key===next)return publish(force);
  key=next;generation++;controller?.abort();controller=new AbortController();
  for(const k of notes.keys())if(!proofs.has(k)||notes.get(k)===undefined)notes.delete(k);
  const rev=generation;
  publish(force);
  // At most the first three distinct items, serially and only on selection.
  queueMicrotask(async()=>{
   for(const proof of [...proofs].slice(0,3)){
    if(rev!==generation||!person())return;
    await fetchNote(person().work.find(r=>r.proof===proof),rev);
   }
  });
 }
 function select(id){
  if(selected!==id)notes.clear();
  selected=id;sync(true);
 }
 function load(id,index){
  const p=person();if(!p||p.id!==id||!Number.isSafeInteger(index))return false;
  return fetchNote(p.work[index],generation);
 }
 return {select,clear,sync,load,get selected(){return selected}};
}
