'use strict';
// 服务器和浏览器共用同一条外链规则。解析地址无 DNS 查询，不预取页面。
const publicHref=raw=>{
 if(typeof raw!=='string'||raw.length>2048||!/^https?:\/\/[^/\\]/i.test(raw))return '';
 const risk=/[\x00-\x1f\x7f\\<>"`\u202a-\u202e\u2066-\u2069]|(?:^|[?&#;/])(?:[^?&#;/]*?(?:token|auth|secre[t]|passwd|password|credential|api[-_]?key|cookie|signature|session|ticket|密钥|密码|口令)|code|key|state|sig|sid|pwd|jwt|otp|client[_-]?id|account[_-]?id|nonce|code_verifier)(?:[=:/]|$)|(?:^|[^a-z])(?:file|javascript|data|blob|ssh|orca|vbscript):|(?:[a-z]:[\\/](?!\/)|\/(?:users|private|volumes|home|etc|tmp|var|opt|proc|root|library|system|applications|usr|mnt|srv|data|run)\/)|(?:bearer\s+|gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-|AKIA|eyJ[A-Za-z0-9_-]*\.)[A-Za-z0-9+./_=-]{10,}|[\w=+-]{42,}/i;
 try{
  if(/\s/.test(raw))return '';
  const url=new URL(raw);
  const hostname=url.hostname.toLowerCase().replace(/\.$/,'');
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||/^https?:\/\/[^/?#]*@/i.test(raw)||
   !/^(?:[\w-]+\.)+[a-z][a-z0-9-]+$/.test(hostname)||/(?:^|\.)(?:localhost|local|lan|internal|home|arpa|corp|onion)$/.test(hostname))return '';
  let text=raw.replace(/^https?:\/\//i,'');
  for(let k=0;k<4;k++){
   if(risk.test(text))return '';
   if(!/%[\da-f]{2}/i.test(text))break;
   text=decodeURIComponent(text);
  }
  if(risk.test(text)||/%[\da-f]{2}/i.test(text))return '';
  return raw;
 }catch{return ''}
};
if(typeof module!=='undefined')module.exports={publicHref};

