// Only fields prepared for the display. Never render raw links, chat text,
// tool events, task descriptions or identifiers on a monitor.
export function activity(b,chats,items,ok){
 const work=[],hold=[],covered=new Set(),chains=new Set();
 if(!ok||b.paused)return {work,hold};
 for(const item of items){
  if(item.limited){
   if(item.pending||item.waiting||item.working)hold.push({number:item.number,title:'内容未在网页显示',when:item.when,state:item.pending?'等你答复':item.waiting?'等待中':'进行中',pending:!!item.pending});
   continue;
  }
  const c=chats.get(item.chat);
  if(!c||item.done||item.snooze)continue;
  const desk=item.desk,title=desk?.title||'事项 '+item.number;
  const row={number:item.number,title,when:item.when};
  if(item.pending||item.waiting){
   hold.push({...row,state:item.pending?'等你答复':'等待中',pending:!!item.pending});continue;
  }
  if(!item.working)continue;
  // Still in progress, but its run cannot be claimed for this Bot or chat.
  if(c.closed||desk?.run===false){hold.push({...row,state:'进行中'});continue}
  const base={...row,bot:b.key,chat:item.chat,item:item.key,proof:desk?.proof,done:desk?.done||0,total:desk?.total||0};
  const runs=desk?.runs||[];
  if(!runs.length){
   if(desk?.unknown||desk?.idle){hold.push({...row,state:desk.unknown?'状态未知':'子任务暂歇'});continue}
   covered.add(item.chat);work.push({...base,state:'进行中',own:true});continue;
  }
  covered.add(item.chat);
  for(const run of runs){
   if(chains.has(run.key))continue;
   chains.add(run.key);
   const separate=runs.length>1&&run.title&&run.title!==title;
   work.push({...base,state:'运行中',crew:run.key,title:separate?run.title:title,
    parent:separate?title:'',branch:run.title&&run.title!==title&&!separate?run.title:'',minutes:run.minutes});
  }
 }
 for(const c of chats.values()){
  if(c.working&&!c.closed&&!covered.has(c.key))work.push({title:c.deskName||'对话进行中',state:'对话中',own:true});
 }
 return {work,hold};
}
export const clockText=m=>!Number.isSafeInteger(m)||m<0?'':m<1?'刚启动':m<60?m+' 分钟前启动':m<1440?Math.floor(m/60)+' 小时前启动':Math.floor(m/1440)+' 天前启动';
export const pendingLabel=p=>p.paused?'已暂停':p.partial?'状态未知':p.concurrent>0?'进行中':p.pending?'等你答复':p.state==='idle'?'空闲':p.state==='wait'?'等待中':'状态未知';
export const progress=r=>r.note?.text?(r.parent?'事项 · ':'')+r.note.text:r.branch||r.parent||(r.total?'子任务已完成 '+r.done+' / '+r.total:'');
export const line=r=>r.number?'事项 '+r.number:'会话';
export const rows=p=>p.work.length?p.work:p.hold;
export function recentTime(n){
 if(!Number.isSafeInteger(n)||n<946684800000||n>32503680000000)return '';
 const d=new Date(n),fmt=x=>String(x).padStart(2,'0');
 return (d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+fmt(d.getHours())+':'+fmt(d.getMinutes());
}
