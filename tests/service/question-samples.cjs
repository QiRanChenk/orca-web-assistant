'use strict';
// 仅在隔离环境生成内存提问。标记指向不存在的合成文件，绝不从磁盘读取。
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),home=require('node:os').homedir();
assert(/^\/private\/tmp\/(?:och126-test|och143)-[a-z0-9_]{8}$/.test(home));
const shared='/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/shared/bots/items/';
const {botItemAskText,BotItemAskSchema}=require(shared+'bot-item-ask.js');
const {botItemQuestionView}=require(shared+'bot-item-question-view.js');
const title='示例空间成员管理方案',context='示例空间使用六位合成成员。后续可能增减，是否增加授权功能由本人决定。';
const prompt='示例空间首版要一起加入新成员授权功能吗？',labels=['先沿用现有六位，有新成员时再加','一起加入逐个授权功能，新成员默认不勾选'];
const marker=(name='核对与交付.md',id=randomUUID())=>'@"'+home+'/Library/Application Support/orca/agent-session-attachments/'+id+'/'+name+'"';
function sample(i,e,kind='business',custom){
 const mark=marker(),accept=kind==='accept';
 const input={context:context+(kind==='plain'?'':'\n\n'+mark),questions:[{
  prompt:accept?'登录后权限提示是否正常？':prompt,
  options:(accept?['正常，通过验收','仍需修改']:labels).map(label=>({label})),recommended:0}]};
 if(kind==='prompt')input.questions[0].prompt+=' '+mark;
 if(kind==='option')input.questions[0].options[0].label='改用 /Users/demo/秘密/样稿.md';
 if(kind==='native')input.questions[0].prompt='是否允许执行命令？';
 if(custom)custom(input,mark);
 const ask=BotItemAskSchema.parse(input);
 e.id='e9136';e.data={ask,text:botItemAskText(ask)};
 Object.assign(i,{title:accept?'权限提示验收':title,lastEventId:e.id,version:5,
  question:botItemQuestionView(e.id,e.data,false,{actor:{...e.actor},at:e.at})});
 return mark;
}
module.exports={sample,context,prompt,labels,marker};
