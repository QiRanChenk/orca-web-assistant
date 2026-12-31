
'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const profile=require('../deployment.cjs').current();
const ROOT=path.resolve(__dirname,'..'), PRIVATE=profile.state, PORT=profile.port, ORIGIN=profile.origin;
const readPrevious=profile.external ? () => null : require('../history.cjs').readPrevious;
const token=(n=32)=>crypto.randomBytes(n).toString('base64url');
const digest=data=>crypto.createHash('sha256').update(data).digest('base64url');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length>0&&crypto.timingSafeEqual(Buffer.from(digest(a)),Buffer.from(digest(b)));
class Failure extends Error{
 constructor(status,code,hint){super(hint);this.status=status;this.code=code}
}
function check(condition,status=403,code='denied',hint='此内容不可用。请检查当前授权或刷新列表。'){
 if(!condition)throw new Failure(status,code,hint);
}
const expectInput=(ok,hint='输入无效，请检查后重试。')=>check(ok,400,'input',hint);
function secureDir(dir){
 if(!fs.existsSync(dir))fs.mkdirSync(dir,{mode:0o700});
 const s=fs.lstatSync(dir);
 if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)||fs.realpathSync(dir)!==dir)throw Error('private directory');
}
function readPrivate(file){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{
  const s=fs.fstatSync(fd);
  if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||s.mode&0o077||s.size>16384)throw Error('private file');
  return fs.readFileSync(fd,'utf8');
 }finally{fs.closeSync(fd)}
}
function plain(t,max=32000){
 if(typeof t!=='string')return '';
 return t.slice(0,max).replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,c=>c==='\r'?'\n':'')
  .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/gi,'[私密内容已隐藏]')
  .replace(/(?:\b(?:password|passwd|secret|authorization|access[_-]?token|refresh[_-]?token|api[_-]?key|token|cookie|client[_-]?secret)\b|密钥|密码|口令)\s*["']?\s*[:=：]\s*[^\n]+/gi,'[凭据已隐藏]')
  .replace(/(?:bearer\s+|gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-|AKIA|eyJ[A-Za-z0-9_-]*\.)[A-Za-z0-9+./_=-]{10,}/gi,'[凭据已隐藏]')
  .replace(/(?:file:\/\/|~?\/(?:Users|private|var|Volumes|tmp|etc|home|root|opt|Library|Applications|System|usr|mnt|srv|data|run|proc)\/|[A-Za-z]:[\\/])[^\n<>）】\])，。]+/g,'[本机路径]')
  .replace(/\b(?:https?|orca|ssh):\/\/[^\s<>）】\])，。]+/gi,'[链接已隐藏]')
  .replace(/(?:^|[\s(\[])\/[^\s/]+\/[^\s）】\])，。]+/g,' [路径已隐藏]')
  .replace(/\b[\w=+/-]{42,}/g,'[长标识已隐藏]');
}
const {publicHref}=require('../web/safe-url.js');
function clean(t,max=32000){
 if(typeof t!=='string')return '';
 const links=[];
 // 先隔离完整网址，避免 https: 的末字母被当作盘符。路径、密钥与内部信封随后剔除。
 let value=t.slice(0,max).replace(/[\ue000\ue001]/g,'').replace(/\r\n?/g,'\n');
 // 逐个向前隔离。同一行用顿号、逗号连写的多个链接互不影响。
 const web=/\bhttps?:\/\/[^\s<>"`，。；！？【】（）]+/gi,src=value;let isolated='',from=0;
 for(let m=web.exec(src);m;m=web.exec(src)){
  let s=m[0];const n=m.index;
  // Markdown 的闭括号后允许紧接中文正文，不把后续字符吸入网址。
  if(src[n-1]==='('&&src[n-2]===']'){
   let depth=0;
   for(let j=0;j<s.length;j++){
    if(s[j]==='(')depth++;
    if(s[j]===')'&&depth--===0){s=s.slice(0,j);break}
   }
  }
  while(/[.,!:;?'*]$/.test(s)||s.endsWith(')')&&s.split(')').length>s.split('(').length||s.endsWith(']')&&s.split(']').length>s.split('[').length)s=s.slice(0,-1);
  const href=publicHref(s),unsafe=!href||/(?:javascript|data|file|blob|orca|ssh):[^\s]*$/i.test(src.slice(Math.max(0,n-48),n));
  isolated+=src.slice(from,n)+(unsafe?'[链接已隐藏]':'\ue000'+(links.push(href)-1)+'\ue001');
  from=web.lastIndex=n+Math.max(s.length,8);
 }
 value=isolated+src.slice(from);

 value=plain(value,value.length).replace(/\b(?:orca_session_id:[\w:-]+|(?:task|ctx|msg|dispatch|run)_[a-f0-9-]{8,}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\b/gi,'[内部标识]')
  .replace(/(?:javascript|vbscript|data|blob|file|ssh|orca):(?:\/\/)?[^\s）)】]*|(?:~\/|\.\.\/)[^\s）)】]+/gi,'[受限内容]');
 return value.replace(/\ue000(\d+)\ue001/g,(_,i)=>links[Number(i)]||'');
}
const uid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[0-9a-f]{4}){3}-[a-f0-9]{12}$/i.test(value);
module.exports={profile,ROOT,PRIVATE,PORT,readPrevious,ORIGIN,token,digest,equal,Failure,check,expectInput,secureDir,readPrivate,clean,uid};

