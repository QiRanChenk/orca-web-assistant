'use strict';
// 文件拦截规则的默认值、格式和读取。服务和插件用同一份，构建时复制进插件。
// 这里只读。修改规则的代码只在插件里，网页服务没有写入规则的能力。
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const MB=1024*1024,TOP=1024,LISTS=['words','starts','endings'],SWITCHES=['hidden','password'];
const FILE='rules.json',BLOCKED=['blocked-menu.json','blocked-connector.json'];
const split=s=>s.split('|').map(text=>({text,on:true}));
// words 出现在名称任意位置，starts 是名称开头的整个词，endings 是后缀。
// words 里的空格可以对应空格、下划线、横线，也可以没有。
const DEFAULTS={
 words:split('备份|机密|证件|身份证|信用卡|银行卡|通讯录|病历|密码|口令|账号|账密|密钥|私钥|令牌|凭证|凭据|证书|验证码|'+
  'passw|secret|token|credential|cookie|oauth|casdoor|wallet|private key|signing key|recovery code|account info|'+
  'apikey|api_key|api-key|authkey|auth_key|auth-key|keyfile|keypair|keyring|keychain|id_rsa|id_ed25519|id_ecdsa|id_dsa|.pem|.env|config.|settings.'),
 starts:split('key|keys|cert|certs|certificate|certificates|private|identity|account|accounts|keystore|ssh|gpg|gnupg|aws|session_|session-|session.|登录|认证|账户|钱包|钥匙串'),
 endings:split('key|crt|cer|der|cert|csr|crl|pub|pem|p12|pfx|p7b|p7c|p7s|p8|pkcs7|pkcs8|pkcs12|gpg|asc|ppk|kdb|kdbx|jks|jceks|bks|keystore|truststore|keychain|keytab|jwk|jwks|pki|pse|srl|'+
  'db|sqlite|sqlite2|sqlite3|passwd|netrc|ovpn|mobileprovision|mobileconfig'),
 hidden:true,password:true,maxMB:TOP
};
const fold=t=>t.normalize('NFKC').toLowerCase();
// 用户填写的字按普通文字处理。返回整理后的文字，不合格时返回空。
function wording(list,value){
 if(typeof value!=='string')return '';
 let t=value.normalize('NFKC').replace(/\s+/g,' ').trim();
 if(list==='endings')t=t.replace(/^\.+/,'').toLowerCase();
 if(!t||t.length>40||/[\p{C}\/\\<>"“”]/u.test(t))return '';
 return list==='endings'&&!/^[\p{L}\p{N}_+-]{1,24}$/u.test(t)?'':t;
}
const exact=(o,keys)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fileRow=f=>/^[a-f0-9]{64}$/.test(f.hash)&&Number.isSafeInteger(f.size)&&f.size>0&&f.size<=TOP*MB&&Number.isSafeInteger(f.at)&&f.at>0&&
 typeof f.name==='string'&&f.name.length>0&&f.name.length<=255&&!/[\p{Cc}\/]/u.test(f.name)&&typeof f.why==='string'&&f.why.length<=200;
// 任何一处不合格就整份不用，不做部分采信。
function valid(d){
 if(!exact(d,['version','revision',...LISTS,...SWITCHES,'maxMB','released'])||d.version!==1||typeof d.revision!=='string'||!/^[\w-]{8,64}$/.test(d.revision))return false;
 for(const k of LISTS){
  if(!Array.isArray(d[k])||d[k].length>300)return false;
  const seen=new Set();
  for(const r of d[k]){
   if(!exact(r,['text','on'])||typeof r.on!=='boolean'||wording(k,r.text)!==r.text||seen.has(fold(r.text)))return false;
   seen.add(fold(r.text));
  }
 }
 return SWITCHES.every(k=>typeof d[k]==='boolean')&&Number.isSafeInteger(d.maxMB)&&d.maxMB>=1&&d.maxMB<=TOP&&
  Array.isArray(d.released)&&d.released.length<=200&&d.released.every(f=>exact(f,['hash','size','name','at','why'])&&fileRow(f));
}
const initial=()=>({version:1,revision:'default-rules',...structuredClone(DEFAULTS),released:[]});
const parts=d=>JSON.stringify([...LISTS,...SWITCHES,'maxMB'].map(k=>d[k]));
const stamp=d=>createHash('sha256').update(parts(d)).digest('hex').slice(0,24);
const isDefault=d=>parts(d)===parts(DEFAULTS);
// 只读本人私有目录里的普通文件。目录或文件被换成链接、放宽权限时都不采信。
function privateText(dir,name,max=512*1024){
 const d=fs.lstatSync(dir);
 if(!d.isDirectory()||d.uid!==process.getuid()||d.mode&0o077||fs.realpathSync(dir)!==dir)throw Error('private directory');
 const fd=fs.openSync(path.join(dir,name),fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const s=fs.fstatSync(fd);
  if(!s.isFile()||s.uid!==process.getuid()||s.nlink!==1||s.mode&0o077||s.size>max)throw Error('private file');
  return fs.readFileSync(fd,'utf8');
 }finally{fs.closeSync(fd)}
}
// 没有文件时用默认规则。读不出或内容不对时同样用默认规则，放行记录全部不算，绝不变成不拦。
function load(dir){
 let text;
 try{text=privateText(dir,FILE)}catch(e){return {rules:initial(),state:e.code==='ENOENT'?'default':'damaged'}}
 try{const d=JSON.parse(text);if(valid(d))return {rules:d,state:'saved'}}catch{}
 return {rules:initial(),state:'damaged'};
}
// 最近被拦的文件。key 说明命中的是哪条规则，规则关掉后面板不再列出。fixed 表示不能放行。
const blockedRow=r=>exact(r,['hash','size','name','at','why','key','fixed'])&&typeof r.fixed==='boolean'&&typeof r.key==='string'&&r.key.length<=60&&fileRow(r);
function blocked(dir,name){
 try{const d=JSON.parse(privateText(dir,name));return Array.isArray(d)&&d.length<=60?d.filter(blockedRow):[]}catch{return []}
}
function active(d,r){
 const [,kind,text]=/^(\w+):?(.*)$/su.exec(r.key)||[];
 if(LISTS.includes(kind))return d[kind].some(x=>x.on&&x.text===text);
 if(SWITCHES.includes(kind))return d[kind];
 return kind==='size'?r.size>d.maxMB*MB:true;
}
module.exports={MB,TOP,LISTS,SWITCHES,FILE,BLOCKED,DEFAULTS,fold,wording,valid,initial,stamp,isDefault,load,blocked,blockedRow,active};
