'use strict';
// 只遮本机路径，其余文字逐字保留。边界拿不准时标为 unclear，由调用方保持只能查看，
// 不猜测、不漏出路径残片，也不悄悄吞掉正文。
const fs=require('node:fs'),os=require('node:os');
const {clean}=require('./base.cjs');
const MARK='［本机路径已隐藏］';
const ROOTS='Users|private|var|Volumes|tmp|etc|home|root|opt|Library|Applications|System|usr|mnt|srv|data|run|proc|bin|sbin|dev|cores|Network';
const START=new RegExp('(?:file:\\/\\/(?:localhost)?)?(?:~?\\/(?:'+ROOTS+')\\/|~\\/|[A-Za-z]:(?:\\\\|\\/(?!\\/)))','g');
const WEB=/\bhttps?:\/\/[^\s<>"`，。；！？【】（）]+/gi;
const PAIRS={'`':'`','"':'"',"'":"'",'“':'”','‘':'’','「':'」','『':'』','《':'》','<':'>','(':')','（':'）','[':']','【':'】'};
const STOP=/[，。；！？：、）】」』”’》<>"'`|]/u;
const EXT=/\.(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{1,8}(?::\d+)?$/;
const HAN=/\p{Script=Han}/u,JOIN=/^[里中的下内上请是和与或选有、]/u;
// 只在本人目录和临时目录核对名称是否存在，不读内容，不碰外接或网络卷。
const probe=p=>{
 const home=os.homedir()+'/';
 const at=p.startsWith('~/')?home+p.slice(2):p.replace(/^file:\/\/(?:localhost)?/,'');
 if(![home,'/tmp/','/private/tmp/'].some(r=>at.startsWith(r))||/[\0\n]/.test(at))return false;
 try{fs.lstatSync(at.replace(/\\ /g,' ').replace(/\/+$/,''));return true}catch{return false}
};
function reach(line,root){
 // 逐字向前。空格只在转义或“Application Support”中算路径的一部分。
 let i=root,open=0;
 for(;i<line.length;i++){
  const ch=line[i];
  if(ch==='\\'&&line[i+1]===' '){i++;continue}
  if(ch===' '&&/\/Application$/.test(line.slice(0,i))&&line.startsWith('Support/',i+1))continue;
  if(/\s/.test(ch)||STOP.test(ch))break;
  if(ch==='('||ch==='[')open++;
  if(ch===')'||ch===']'){if(!open)break;open--}
  if(/[,;:!?]/.test(ch)&&!/[^\s]/.test(line[i+1]||''))break;
 }
 return i;
}
function extent(line,root){
 const end=reach(line,root);
 let run=line.slice(0,end).replace(/[.,;:!?*_~]+$/,'');
 if(run.length<root)run=line.slice(0,root);
 // 扩展名后紧接正文：a.png里的第二版。
 const slash=run.lastIndexOf('/'),glued=/\.(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{1,8}(?=\p{Script=Han})/u.exec(run.slice(slash+1));
 // 同一行更长的真实文件名优先，例如名称里带空格或逗号。
 const limit=line.slice(0,400);
 for(let n=limit.length;n>run.length;n--){
  const p=limit.slice(0,n),next=line[n];
  if(/[\s，。；！？：、,;.]$/u.test(p)||next&&!/[\s，。；！？：、,;.）】」』”’》)\]]/u.test(next))continue;
  if(probe(p))return {end:n};
 }
 if(EXT.test(run))return {end:run.length};
 if(glued&&!probe(run))return {end:slash+1+glued.index+glued[0].length};
 if(probe(run))return {end:run.length};
 // 目录名后紧接正文：样稿目录里的三版。
 for(let n=run.length-1;n>slash+1&&n>=root;n--)if(JOIN.test(run.slice(n))&&probe(run.slice(0,n)))return {end:n};
 const last=run.slice(slash+1),rest=line.slice(run.length).split(START)[0];
 const attached=/[A-Za-z0-9_)-]\p{Script=Han}/u.test(last)||/[里的请选哪吗]/u.test(last)||last.length>40;
 const trailing=/^\s+[A-Za-z0-9]/.test(rest)||/[\/\\]|\.[A-Za-z][A-Za-z0-9]{0,7}(?![A-Za-z0-9])/.test(rest);
 return attached||trailing?{end:line.length,unclear:true}:{end:run.length};
}
function mask(value){
 if(typeof value!=='string')return {text:'',count:0,unclear:false,paths:[]};
 const web=[...value.matchAll(WEB)].map(m=>[m.index,m.index+m[0].length]),paths=[];
 let out='',from=0,unclear=false,m;START.lastIndex=0;
 while((m=START.exec(value))){
  const at=m.index,before=value[at-1]||'';
  // 网址里的同名段落不是本机路径。紧贴在字母数字后的写法交给原有拦截。
  if(web.some(([a,b])=>at>=a&&at<b)||/[A-Za-z0-9._~\/\\-]/.test(before)){START.lastIndex=at+1;continue}
  const nl=value.indexOf('\n',at),line=value.slice(at,nl<0?value.length:nl);
  let end;const close=PAIRS[before];
  if(close){
   let depth=0;end=-1;
   for(let i=0;i<line.length;i++){if(line[i]===close){if(!depth){end=i;break}depth--}else if(line[i]===before)depth++}
  }
  if(close&&end>=m[0].length);
  else{const x=extent(line,m[0].length);end=x.end;unclear||=!!x.unclear}
  paths.push(line.slice(0,end));out+=value.slice(from,at)+MARK;from=START.lastIndex=at+end;
 }
 return {text:out+value.slice(from),count:paths.length,unclear,paths};
}
const invisible=/[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cs}\p{Cc}]/u;
const secret=/-----BEGIN|(?:password|passwd|secret|token|credential|api[_-]?key|私钥|密钥|密码|口令|凭据|凭证|令牌|__OWA_PRIVATE_WORD__|keychain|钥匙串)|\.(?:pem|key|p12|pfx|kdbx?|jks|keystore|ppk|netrc|npmrc|env)(?:$|[\/.])|id_(?:rsa|ed25519|ecdsa|dsa)|(?:gh[pousr]_|github_pat_|sk-|xox[baprs]-|AKIA|eyJ)[A-Za-z0-9+._=-]{10,}/i;
// 遮住路径后，剩下的文字必须一字不差地显示。路径本身指向密钥、凭证的同样不放行。
function flaw(value,masked=mask(value)){
 if(typeof value!=='string'||invisible.test(value.replaceAll('\n',''))||clean(masked.text)!==masked.text||
  masked.paths.some(p=>secret.test(p)))return 'restricted';
 return masked.unclear?'unclear':'';
}
module.exports={MARK,mask,flaw};
