'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHmac}=require('node:crypto');
const {check,Failure,token,equal,secureDir,readPrivate}=require('./base.cjs');

// 登录后只恢复经过校验的选择。改名或同名新建的助手需要重新授权。
class SelectionStore{
 #key;
 constructor(base,binding){
  check(typeof binding==='string'&&/^[\w-]{43}$/.test(binding));
  this.#key=createHmac('sha256',Buffer.from(binding,'base64url')).update('web assistant / selection / v1').digest();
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
   const local=this.#inspect(),raw=local?readPrivate(this.where):null;
   if(raw===null)return {saved:false,bots:[]};
   const obj=JSON.parse(raw),list=obj.list;
   if(obj.v!==1||!Array.isArray(list)||list.length>32||new Set(list).size!==list.length||
     !list.every(s=>typeof s==='string'&&/^[\w-]{43}$/.test(s))||
     !equal(obj.seal,this.#tag(['chosen',1,list])))throw Error('settings');
   const bots=roster.filter(b=>list.includes(this.#mark(b)));
   if(bots.length!==list.length){
    // 不以同名助手补位。只有本机名单读取成功，才清退已经消失的授权。
    this.save(bots);
    return {saved:true,bots,notice:'部分助手已移除或变化。请在「管理助手」重新选择需要的助手。'};
   }
   return {saved:true,bots};
  }catch{return {saved:false,bots:[],notice:'上次选择无法安全恢复，当前未授权任何助手。请重新选择并保存。'}}
 }
 save(bots){
  try{
   this.#inspect();
   const list=bots.map(b=>this.#mark(b)).sort();
   const value=JSON.stringify({v:1,list,seal:this.#tag(['chosen',1,list])});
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
