// 请求适配。插件自己不改代码、不签名、不安装，只做两件事：写一份只含版本和失败项的请求文件，
// 再用 Orca 官方命令立即运行使用者事先建好的那个自动化。收件人和提示词都在自动化里，这里改不了。
import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {version,desktopVersion} from './contract.mjs'
import {problem} from './channel.mjs'

export const automation='__OWA_ADAPT_AUTOMATION__'
export const FILE='适配请求.json'
const day=86400000
export const issueText={version:'版本号超出自检范围',signature:'Orca 签名',modules:'共享模块',read:'读取被拒绝',fields:'返回字段',roster:'助手名册',bots:'助手列表',
  chats:'会话列表',items:'事项列表',item:'事项详情',history:'对话记录',options:'对话选项',send:'发送和答复',new:'新建对话',model:'切换模型',command:'清空和压缩',external:'外网服务自检'}
const known=list=>[...new Set(list)].filter(k=>Object.hasOwn(issueText,k))

export function request(s,by,at=Date.now()){
  return {format:1,by:by==='person'?'person':'auto',at:new Date(at).toISOString(),
    orca:{verified:desktopVersion,installed:/^[\w.+-]{1,32}$/.test(s.orca)?s.orca:'unknown'},web:version,plugin:'__OWA_PLUGIN_VERSION__',
    stopped:stopped(s),issues:known(s.issues).map(k=>issueText[k])}
}
// 整体停用。只有这种情况才会自动提交。
export const stopped=s=>s.host!=='tested'&&(s.host==='other'||s.local==='version'||s.relay==='version')
// 同一 Orca 版本自动只提交一次。人工可以在失败、结果不明、换过网页助手版本或一天后再提交。
export function allowed(s,record,by,now=Date.now()){
  if(s.host==='tested'||!s.orca)return false
  const same=record?.orca===s.orca
  if(by!=='person')return stopped(s)&&!same
  if(!same)return true
  if(record.state==='sending')return now-record.at>120000
  return record.state!=='sent'||record.web!==version||now-record.at>day
}
export function stateOf(s,record,now=Date.now()){
  if(!record||record.orca!==s.orca)return 'idle'
  if(record.state==='sending')return now-record.at>120000?'unknown':'sending'
  return record.state==='sent'&&(record.web!==version||now-record.at>day)?'again':record.state
}

export function desk({cli,env,profile,folder,valid,id=automation,run=execFile}){
  if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))return null
  const call=(args,timeout)=>new Promise(resolve=>run(cli,[...args,'--environment','local','--json'],
    {encoding:'utf8',maxBuffer:512*1024,timeout,env:{...env,ORCA_USER_DATA_PATH:profile},shell:false},(error,out)=>{
      let d;try{d=JSON.parse(out)}catch{}
      resolve(d&&typeof d==='object'?d:null)
    }))
  return {
    async ready(){
      const d=(await call(['status'],6500))?.result
      return Boolean(valid()&&d?.target?.kind==='local'&&d.app?.running&&d.runtime?.reachable&&d.runtime.state==='ready')
    },
    // sent：Orca 已接受。failed：明确没有执行。unknown：结果不明，不自动再试。
    async submit(body){
      if(!valid())throw problem('unsafe')
      const s=fs.lstatSync(folder)
      if(!s.isDirectory()||s.uid!==process.getuid()||s.mode&0o077||fs.realpathSync.native(folder)!==folder)throw problem('unsafe')
      const file=path.join(folder,FILE),next=path.join(folder,'.'+randomUUID())
      fs.writeFileSync(next,JSON.stringify(body,null,1)+'\n',{mode:0o600,flag:'wx'})
      fs.renameSync(next,file)
      const d=await call(['automations','run','--id',id],20000)
      if(d?.ok===true)return 'sent'
      return d?.ok===false&&!/timeout|unavailable|disconnect|closed|unknown/i.test(String(d.error?.code))?'failed':'unknown'
    }
  }
}
