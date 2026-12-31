'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHmac}=require('node:crypto');
const {check,Failure,token,equal,secureDir,readPrivate,readPrevious}=require('./base.cjs');

// 已绑定本人重新完成统一登录后才能构造。磁盘仅保存经过鉴别的、不透明的
// 助手偏好，不保存登录态、本人标识、助手名、原始 ID、凭据或会话数据。
class SelectionStore{
 #key;
 constructor(base,binding){
  check(typeof binding==='string'&&/^[\w-]{43}$/.test(binding));
  this.#key=createHmac('sha256',Buffer.from(binding,'base64url')).update(require('../deployment.cjs').current().selectionContext).digest();
  this.base=base;this.where=path.join(base,'assistant-selection.json');
 }
 #tag(payload){
  return createHmac('sha256',this.#key).update(JSON.stringify(payload)).digest('base64url');
 }
 #mark(b){return this.#tag(['bot',b.id,b.name])}
 #inspect(){
  secureDir(this.base);
  const stat=fs.lstatSync(this.where,{throwIfNoEntry:false});
  if(!stat)return false;
  if(!stat.isFile()||stat.uid!==process.getuid()||stat.nlink!==1||(stat.mode&0o777)!==0o600)throw Error('settings');
  return true;
 }
 load(roster){
  try{
   const local=this.#inspect(),raw=local?readPrivate(this.where):readPrevious(this.base);
   if(raw===null)return {saved:false,bots:[]};
   const obj=JSON.parse(raw),list=obj.list;
   // The local adapter still admits exactly the original FAMILY. A
   // different, larger trusted roster can carry existing explicit grants.
   // Never derive eligibility from the browser, a nickname or a saved count.
   const capacity=Math.max(require('./orca.cjs').FAMILY.length,roster.length);
   if(obj.v!==1||!Array.isArray(list)||list.length>capacity||new Set(list).size!==list.length||
     !list.every(s=>typeof s==='string'&&/^[\w-]{43}$/.test(s))||
     !equal(obj.seal,this.#tag(['chosen',1,list])))throw Error('settings');
   const bots=roster.filter(b=>list.includes(this.#mark(b)));
   if(bots.length!==list.length){
    // 不以同名助手补位。只有本机名单读取成功，才清退已经消失的授权。
    this.save(bots);
    return {saved:true,bots,notice:'部分助手已移除或变化。请在「管理助手」重新选择需要的助手。'};
   }
   if(!local)this.save(bots);
   return {saved:true,bots};
  }catch{return {saved:false,bots:[],notice:'上次选择无法安全恢复，当前未授权任何助手。请重新选择并保存。'}}
 }
 save(bots){
  try{
   this.#inspect();
   const list=bots.map(b=>this.#mark(b)).sort();
   const value=JSON.stringify({v:1,list,seal:this.#tag(['chosen',1,list])});
   if(Buffer.byteLength(value)>16384)throw Error('settings');
   const stage=this.where+'.'+token(12),fd=fs.openSync(stage,'wx',0o600);
   try{fs.writeFileSync(fd,value);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   fs.renameSync(stage,this.where);
   const dir=fs.openSync(this.base,fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW|fs.constants.O_RDONLY);
   try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}
  }catch{
   throw new Failure(503,'preferences','未能安全保存，当前已停用全部助手。请检查本机私有目录并重试，下次登录前请确认保存成功。');
  }
 }
}
module.exports={SelectionStore};

