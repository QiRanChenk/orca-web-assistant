'use strict';
// 文件有没有被改过，只在这里判断。聊天、事项、弹窗、收件盘、目录和打包都用这一份。
// 打开、隔离标记、改名标签和权限位只影响 ctime，不代表内容改动。
// contents 用来认同一版内容，frozen 只用来发现读取过程中的任何动静。
const contents=s=>[s.dev,s.ino,s.mtimeMs,s.birthtimeMs,s.size].join('-');
const frozen=s=>[s.dev,s.ino,s.ctimeMs,s.mtimeMs,s.size].join('-');
// x.written 是修改时间和创建时间中较晚的一个，因此覆盖保存、替换和删除后重建都算改动。
// known 为空表示没有当时的版本可比对。
// 旧记录里的签名含 ctime，比较时去掉这一项。
const lasting=t=>String(t).split('-').filter((_,i)=>i!==2).join('-');
function verdict(x,at,{slack=0,bytes=null,known=''}={}){
 const edited=x.written>at+slack||bytes!=null&&x.size!==bytes||!!known&&known!==x.version;
 return {edited,unsure:!edited&&x.moved>at};
}
const MIDWAY='下载途中文件有变化，已中止，避免拿到新旧混杂的内容。请重新打开后再下载。';
module.exports={lasting,contents,frozen,verdict,MIDWAY};
