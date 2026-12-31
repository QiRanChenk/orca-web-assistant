'use strict';
// Loaded only by runtime.cjs in its isolated synthetic HOME.
module.exports=({app,bots,uuid})=>{
 const {botItemAskText,BotItemAskSchema}=require(app+'shared/bots/items/bot-item-ask.js');
 const {botItemQuestionView}=require(app+'shared/bots/items/bot-item-question-view.js');
 const at=Date.now(),rows=[];
 for(const [n,[title,text]]of [
  ['整理本周版本说明','已汇总移动端改动，正在核对更新顺序。'],
  ['优化日历视图','已完成跨月日期的显示测试。'],
  ['检查通知设置','正在整理不同设备的偏好。'],
  ['复核搜索记录','已核对最近使用记录。'],
  ['修改快捷入口','已核对菜单布局。'],
  ['确认工具栏方案','仅作合成验收。'],
  ['设备连接检查','已核对两组模拟数据，正在整理结果。'],
  ['核对家庭端提醒','已完成提醒时段的检查。'],
  ['隐私测试 /private/lab-only','不应显示 /private/lab-only']
 ].entries()){
  const b=bots[n===6||n===7?1:0],c=b.chats[0],number=210+n,t=at-60000*(n+1);
  const e={id:'e'+number,at:t,kind:'commented',actor:{kind:'bot',botId:b.id,chatId:c.id},data:{text}};
  const pending=n===5;
  const item={uid:'it_'+uuid(),number,owner:{botId:b.id},chat:{id:c.id,kind:'home',title:c.title},madeBy:{botId:b.id,chatId:c.id},
   title,status:pending?'needs_you':'working',updatedAt:t,lastEventId:e.id,version:2,links:pending?[]:[{kind:'dispatch',state:'working',ref:'lab-'+n,startedAt:t-180000}]};
  if(pending){
   const ask=BotItemAskSchema.parse({context:'仅为隔离演示。',questions:[{prompt:'工具栏放在哪一侧？',options:[{label:'左侧'},{label:'右侧'}],recommended:0}]});
   e.data={ask,text:botItemAskText(ask)};item.question=botItemQuestionView(e.id,e.data,false,{actor:e.actor,at:t});
  }
  rows.push({item,events:[e]});
 }
 return (method,a,cfg,b)=>{
  if(method==='bots.roster'&&cfg.duplicate)return {bots:[...bots,{...bots[0],id:uuid()}]};
  if(method==='bots.chats')return {botId:b.id,bot:b.name,chats:b.chats.map(c=>({...c,lastTurn:{state:c.home&&!cfg.idle?'working':'completed'}}))};
  if(method==='bots.items.list'){
   const items=rows.map(r=>r.item).filter(i=>!cfg.idle&&i.owner.botId===b.id&&(a.all||a.statuses.includes(i.status)));
   return {botId:b.id,botName:b.name,items};
  }
  if(method==='bots.items.show')return rows.find(row=>row.item.uid===a.item);
 };
};
