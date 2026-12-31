'use strict';
// 文件规则的唯一判断处。名称、内容、压缩包成员、目录展开和整包下载都从这里取结论。
// 结论分两种：fixed 是固定保护，不能关也不能放行；其余可以在 Mac 的插件面板里调整或单件放行。
const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const {profile,secureDir}=require('./base.cjs');
const {frozen}=require('./versions.cjs');
const R=require('./rules.cjs');
const DIR=path.join(profile.shared,'文件规则'),MINE=R.BLOCKED[Number(profile.external)];

// 固定保护：名称里的控制字符、密钥和凭据文件、密钥和凭据目录。
const ODD=/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069\ue000-\ue0ff\\]/;
const KEYS=/^(?:\.env(?:\.(?!example$|sample$|template$).*)?|\.npmrc|\.git-credentials|id_(?:rsa|ed25519|ecdsa|dsa)|credentials(?:\.json)?)$|\.(?:pem|p12|pfx|p8|pkcs8|pkcs12|ppk|jks|jceks|bks|keystore|keychain(?:-db)?|kdbx?|keytab|netrc)(?:\.|$)/i;
const VAULT=/^\.*(?:ssh|gpg|gnupg|aws|keys?|certs?|certificates?|secrets?|tokens?|keystore|钱包|证书|签名证书)$|凭证|凭据|私钥|口令|密码|账密|密钥|令牌|钥匙串|secret|credential|passw|keychain|keyring|private[ _-]?key|signing[ _-]?key|api[_-]?key/i;
const OWNER=/__OWA_PRIVATE_WORD__/i;
const FIXED={odd:'文件名里有看不见的特殊字符',keys:'这是密钥或凭据文件',vault:'文件在密钥或凭据目录里'};

const escaped=t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function compile(d){
 const on=k=>d[k].filter(r=>r.on).map(r=>({text:r.text,low:R.fold(r.text)}));
 const words=on('words').map(r=>({...r,loose:r.low.includes(' ')?new RegExp(r.low.split(' ').map(escaped).join('[ _-]?')):null}));
 return {words,starts:on('starts'),endings:on('endings')};
}
// 一段名称命中的可调规则。folder 只影响说明文字。
function match(rules,seg,folder){
 const s=R.fold(seg),what=folder?'文件夹名':'文件名';
 for(const r of rules.words)if(r.loose?r.loose.test(s):s.includes(r.low))return {key:'words:'+r.text,why:what+'含“'+r.text+'”'};
 for(const r of rules.starts)if(s.startsWith(r.low)&&(/[ _.-]$/.test(r.low)||s.length===r.low.length||/[ _.-]/.test(s[r.low.length])))return {key:'starts:'+r.text,why:what+'以“'+r.text+'”开头'};
 for(const r of rules.endings){
  const at=s.indexOf('.'+r.low);
  for(let i=at;i>=0;i=s.indexOf('.'+r.low,i+1)){const c=s[i+1+r.low.length];if(c===undefined||c==='.')return {key:'endings:'+r.text,why:what+'后缀是“.'+r.text+'”'}}
 }
 return null;
}
// 名称的结论先记住，规则文件一变就清空。
const verdicts=new Map();
let fresh=false,held={id:'',rules:R.initial(),state:'default'};
held.stamp=R.stamp(held.rules);held.match=compile(held.rules);
// 每轮处理都重新看一眼规则文件，面板保存后不用重启，两个入口同时生效。
function current(){
 if(fresh)return held;
 fresh=true;setImmediate(()=>{fresh=false}).unref();
 let id='none';
 try{const s=fs.lstatSync(path.join(DIR,R.FILE),{bigint:true}),d=fs.lstatSync(DIR);id=[s.dev,s.ino,s.mtimeNs,s.ctimeNs,s.size,s.mode,s.nlink,d.ino,d.mode].join('-')}catch(e){if(e.code!=='ENOENT')id='unreadable'}
 if(id!==held.id){const x=R.load(DIR);held={id,...x,stamp:R.stamp(x.rules),match:compile(x.rules)};verdicts.clear()}
 return held;
}
// 判断一段相对路径。最后一段是文件名，以斜杠结尾时全部是文件夹。
function judge(rel,{hidden=true}={}){
 current();
 const k=hidden+rel;let v=verdicts.get(k);
 if(v===undefined){
  v=weigh(rel,hidden);
  if(rel.length<=1000){if(verdicts.size>=20000)verdicts.clear();verdicts.set(k,v)}
 }
 return v;
}
function weigh(rel,hidden){
 const plain=rel.normalize('NFKC'),segs=plain.split('/'),name=segs.pop();
 if(ODD.test(plain))return {fixed:true,why:FIXED.odd};
 if(OWNER.test(plain)||segs.some(s=>VAULT.test(s)))return {fixed:true,why:FIXED.vault};
 if(KEYS.test(name)||segs.some(s=>KEYS.test(s)))return {fixed:true,why:FIXED.keys};
 const {rules,match:m}=current();
 for(const [i,s]of [...segs,name].entries()){
  if(!s)continue;
  if(hidden&&rules.hidden&&/^[.~]/.test(s))return {key:'hidden',why:'这是隐藏文件（名称以点或波浪号开头）'};
  const hit=match(m,hidden?s:s.replace(/^\.+/,'')||'x',i<segs.length);if(hit)return hit;
 }
 return null;
}
const oversize=size=>{const {maxMB}=current().rules;return size>maxMB*R.MB?{key:'size',why:'文件超过设定的 '+(maxMB>=1024?'1 GB':maxMB+' MB')+' 上限'}:null};

// 内容。HARD 是真实私钥、平台密钥和登录令牌，固定拦截。
const HARD=/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----|PuTTY-User-Key-File-\d|github_pat_[\w-]{15,}|(?:sk-proj-|sk-ant-|gh[pousr]_|xox[baprs]-)[A-Za-z0-9_-]{16,}|AKIA[A-Z0-9]{16}(?![A-Za-z0-9])/;
const LOGIN=/bearer\s+[A-Za-z0-9+./_=-]{16,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}/i;
const PUBLIC=/-----BEGIN (?:[A-Z ]+ )?(?:CERTIFICATE|PUBLIC KEY)-----|^ssh-(?:rsa|ed25519) AAAA/m;
const FIELD=/(?:client_secret|api[_-]?key|access_token|refresh_token)["']?\s*[:=]\s*["']?[^\s"'<>;,(){}]{6,}|(?:密钥|私钥)\s*[:=：]\s*[!-;=?-~]{6,}/i;
const PASSWORD=/(?:passwd|password)["']?\s*[:=]\s*["']?[^\s"'<>;,(){}]{6,}|(?:密码|口令)\s*[:=：]\s*[!-;=?-~]{6,}/i;
const SOFT={
 public:{key:'public',why:'内容里有证书或公钥'},field:{key:'field',why:'内容里有疑似密钥的字段'},password:{key:'password',why:'内容里有疑似密码的文字'}
};
const secretText=(s,text=true)=>HARD.test(s)||text&&LOGIN.test(s);
function softText(s,text=true){
 if(PUBLIC.test(s))return SOFT.public;
 if(!text)return null;
 return FIELD.test(s)?SOFT.field:current().rules.password&&PASSWORD.test(s)?SOFT.password:null;
}

// 放行只认内容摘要。摘要按文件当时的状态记住，任何动静都会重新计算。
const sums=new Map();
const at=(p,s)=>p+'\0'+frozen(s);
function keep(k,v){if(sums.size>=2000)sums.delete(sums.keys().next().value);sums.set(k,v);return v}
const released=(hash,size)=>current().rules.released.some(f=>f.hash===hash&&f.size===size);
function cleared(p,s){
 if(!current().rules.released.some(f=>f.size===s.size))return false;
 const k=at(p,s);let hash=sums.get(k);
 if(!hash){
  let fd;
  try{
   fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
   if(frozen(fs.fstatSync(fd))!==frozen(s))return false;
   const sum=createHash('sha256'),b=Buffer.allocUnsafe(4*R.MB);
   for(let n;(n=fs.readSync(fd,b,0,b.length,null))>0;)sum.update(b.subarray(0,n));
   if(frozen(fs.fstatSync(fd))!==frozen(s))return false;
   hash=keep(k,sum.digest('hex'));
  }catch{return false}finally{if(fd!==undefined)fs.closeSync(fd)}
 }
 return released(hash,s.size);
}

// 最近被拦的文件，供面板列出。每个入口只写自己的一份，写不进去不影响拦截。
let rows,job=Promise.resolve(),waiting=0;const noted=new Set();
function write(){
 try{
  secureDir(profile.shared);secureDir(DIR);
  const tmp=path.join(DIR,'.'+randomUUID());
  fs.writeFileSync(tmp,JSON.stringify(rows),{flag:'wx',mode:0o600});
  try{fs.renameSync(tmp,path.join(DIR,MINE))}catch(e){fs.unlinkSync(tmp);throw e}
 }catch{}
}
function record(hash,size,name,hit){
 rows??=R.blocked(DIR,MINE);
 const row={hash,size,name:path.basename(name).normalize('NFC').slice(0,255),at:Date.now(),why:hit.why,key:hit.fixed?'fixed':hit.key,fixed:!!hit.fixed};
 if(!R.blockedRow(row)||rows.some(r=>r.hash===hash&&r.name===row.name&&r.key===row.key))return;
 rows=[row,...rows.filter(r=>r.hash!==hash||r.name!==row.name)].slice(0,40);write();
}
// 按名称或大小拦下的文件还没有读过内容。在后台逐个算出摘要后再列出，不拖慢网页。
function note(p,s,hit,name=p){
 const k=at(p,s)+'\0'+hit.key;
 if(noted.has(k)||waiting>=200||s.size>R.TOP*R.MB)return;
 if(noted.size>=5000)noted.clear();
 noted.add(k);waiting++;
 job=job.then(async()=>{
  let h;
  try{
   let hash=sums.get(at(p,s));
   if(!hash){
    h=await fs.promises.open(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
    if(frozen(await h.stat())!==frozen(s))return;
    const sum=createHash('sha256'),b=Buffer.allocUnsafe(4*R.MB);
    for(let n;(n=(await h.read(b,0,b.length,null)).bytesRead)>0;)sum.update(b.subarray(0,n));
    if(frozen(await h.stat())!==frozen(s))return;
    hash=keep(at(p,s),sum.digest('hex'));
   }
   record(hash,s.size,name,hit);
  }catch{noted.delete(k)}finally{waiting--;await h?.close().catch(()=>{})}
 });
}
const settled=()=>job;

// 给网页看的说明。只写规则和做法，不含路径，也不含命中的内容。
const RELEASE='可在 Mac 的网页助手面板放行。',ADJUST='可在 Mac 的网页助手面板调整规则。';
const soft=(hit,folder=false)=>'rule:'+hit.why+'，已拦截。'+(folder?ADJUST:RELEASE);
const ruled=reason=>typeof reason==='string'&&reason.startsWith('rule:')?reason.slice(5):'';
module.exports={DIR,MINE,current,judge,oversize,secretText,softText,released,cleared,note,record,settled,soft,ruled};
