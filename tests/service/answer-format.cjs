'use strict';
const {loadLib}=require('./fixture.cjs'),{formatAnswer}=loadLib('core'),assert=require('node:assert/strict');
const tests=[];
for(const label of ['其他','其它（请填写）','其他方式','Other (specify)']){
 const q={questions:[{title:'印刷工艺',options:[{label:'烫金'},{label}],multi:true},{title:'扉页标题',options:[]}]};
 for(const [picks,text,more,accept] of [
  [[], '', '标题',false],[[0],'','标题',true],[[0,1],'','标题',false],[[1],' \n\t','标题',false],[[1],'\u200b','标题',false],
  [[0,1],'压纹','标题',true],[[],'直接文字','标题',true],[[0],'','  ',false],[[0],'','\u200b',false],[[0,2],'压纹','标题',false]
 ]){
  const run=()=>formatAnswer(q,{answers:[{picks,text},{picks:[],text:more}],note:'整体补充'});
  if(accept)assert.ok(run().includes('标题'));else assert.throws(run);
  tests.push({label,picks,accept});
 }
}
console.log(JSON.stringify({checks:tests.length}));
