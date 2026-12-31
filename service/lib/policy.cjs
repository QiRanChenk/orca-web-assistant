'use strict';
// A fixed, one-shot read-only policy decision. No stdin, request arguments,
// accounts, tokens, management credentials or command output cross the boundary.
const {spawn}=require('node:child_process'),path=require('node:path'),os=require('node:os');
const {ROOT}=require('./base.cjs');
const home=os.homedir();
const python=path.join(home,__OWA_POLICY_PYTHON__);
function checkPolicy(){
 return new Promise(resolve=>{
  const p=spawn(python,['-I','-B',path.join(ROOT,'policy_check.py')],{
   stdio:'ignore',cwd:ROOT,timeout:12000,killSignal:'SIGKILL',
   env:{HOME:home,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'zh_CN.UTF-8'}});
  p.once('error',()=>resolve(false));
  p.once('close',code=>resolve(code===0));
 });
}
module.exports={checkPolicy};
