// Two explicit host launch contracts. Host policy is checked by Orca first.
// This module does not process host approvals or accept switches from the UI.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {hostKind,pendingText} from './host.mjs'

const app='/Applications/Orca.app'
const contents=app+'/Contents'
export const cli=contents+'/Resources/bin/orca'
const desktop=contents+'/MacOS/Orca'
const helper=contents+'/Frameworks/Orca Helper.app'
const helperExec=helper+'/Contents/MacOS/Orca Helper'
const runtime=contents+'/Resources/runtime/bun-aot/orca-runtime'
const js=contents+'/Resources/app.asar.unpacked/out/main/plugin-host-entry.js'
const key='local.__OWA_PLUGIN_ID__'
const release='__OWA_PLUGIN_VERSION__'
const team='6CX3WHS9HZ'
const hash=/^[a-f0-9]{64}$/
const no=()=>{throw Error('identity')}
const assert=ok=>{if(!ok)no()}

// In a compiled Bun process JS argv is normalized; the OS command is not.
// An arbitrary Bun script, including an Orca run-script child, cannot qualify.
export function workerKind(f) {
  if(f.platform!=='darwin'||!Number.isSafeInteger(f.uid)||f.uid<=0||f.uid!==f.childUid||
    f.uid!==f.ownerUid||!Number.isSafeInteger(f.ppid)||f.ppid<=1||f.ppid!==f.ownerPid||
    !f.connected||!f.ipc||f.ownerExec!==desktop||f.exec!==f.childExec)return null
  if(f.exec===runtime && f.bun===true && f.command===runtime+' --orca-internal-child plugin-host-entry')return 'bun'
  if(!f.bun && [desktop,helperExec].includes(f.exec) && f.entry===js &&
    [f.exec+' '+js,f.exec+' --max-semi-space-size=4 '+js].includes(f.command))return 'electron'
  return null
}

export function installBoundary({folder,home,account,profile}) {
  if(typeof home!=='string'||!/^\/Users\/[^/]+$/.test(home)||home!==account||typeof folder!=='string')return false
  return profile===home+'/Library/Application Support/orca' &&
    path.dirname(folder)===path.join(profile,'plugins',key) && hash.test(path.basename(folder)) &&
    path.normalize(folder)===folder
}
export function inspected(d,folder) {
  const item=d?.result, p=item?.plugin, g=p?.grants
  return Boolean(d?.ok && item?.valid && item.path===folder && item.contentHash===path.basename(folder) &&
    p?.pluginKey===key && p.version===release && p.needsApproval===true &&
    g?.execution==='trusted-worker' && g.capabilities?.length===1 && g.capabilities[0].kind==='storage:own' &&
    g.contributions?.map(c=>c.kind).join(',')==='panels,commands,statusBarItems')
}
function processInfo(pid,run) {
  const line=run('/bin/ps',['-ww','-p',String(pid),'-o','uid=,ppid=,comm='])
  const m=/^(\d+)\s+(\d+)\s+(.+)$/.exec(line)
  assert(m)
  return {uid:Number(m[1]),ppid:Number(m[2]),exec:m[3]}
}
export function factsFromOS(run) {
  const owner=process.ppid, self=processInfo(process.pid,run), parent=processInfo(owner,run)
  return {
    platform:process.platform,uid:process.getuid(),childUid:self.uid,ownerUid:parent.uid,
    ppid:self.ppid,ownerPid:owner,ownerExec:parent.exec,childExec:self.exec,
    command:run('/bin/ps',['-ww','-p',String(process.pid),'-o','command=']),
    exec:process.execPath,entry:process.argv[1],bun:!!process.versions.bun,
    connected:process.connected===true,ipc:typeof process.send==='function'
  }
}
function owned(dir,uid){
  const s=fs.lstatSync(dir)
  return s.isDirectory()&&s.uid===uid&&!(s.mode&0o022)&&fs.realpathSync.native(dir)===dir
}
export function currentInstall(folder,uid) {
  const f=path.join(path.dirname(folder),'current')
  const s=fs.lstatSync(f)
  return s.isFile()&&s.uid===uid&&s.nlink===1&&!(s.mode&0o022)&&s.size===64&&
    fs.realpathSync.native(f)===f&&fs.readFileSync(f,'utf8')===path.basename(folder)
}
export function checkSignature(file,identifier,run) {
  assert(fs.realpathSync.native(file)===file)
  run('/usr/bin/codesign',['--verify','--strict',
    '-R=anchor apple generic and certificate leaf[subject.OU] = "'+team+'" and identifier "'+identifier+'"',file])
}
export function verifyOrigin(folder,notify=()=>{}) {
  let stage='运行环境'
  try {
    assert(process.platform==='darwin'&&process.getuid()>0&&process.ppid>1&&process.connected===true)
    const {homedir:account,username:user}=os.userInfo()
    const home=os.homedir(),profile=process.env.ORCA_USER_DATA_PATH
    stage='本机用户和安装位置'
    assert(installBoundary({folder,home,account,profile}))
    const uid=process.getuid(), owner=process.ppid
    for(const dir of [home,profile,path.join(profile,'plugins'),path.dirname(folder),folder])assert(owned(dir,uid))
    assert(currentInstall(folder,uid))
    const env={HOME:home,USER:user,LANG:'zh_CN.UTF-8',PATH:'/usr/bin:/bin:/usr/sbin:/sbin'}
    const deadline=Date.now()+7000
    const run=(file,args)=>{
      const timeout=deadline-Date.now()
      assert(timeout>0)
      return execFileSync(file,args,{env,timeout,encoding:'utf8',stdio:['ignore','pipe','pipe'],
        maxBuffer:512*1024,shell:false}).trim()
    }
    stage='桌面父进程和插件入口'
    const facts=factsFromOS(run)
    const kind=workerKind(facts)
    assert(kind && facts.ownerPid===owner && fs.realpathSync.native(facts.exec)===facts.exec)
    stage='Orca 签名'
    checkSignature(app,'com.stablyai.orca',run)
    if(kind==='bun')checkSignature(runtime,'orca-runtime',run)
    if(facts.exec===helperExec)checkSignature(helper,'com.stablyai.orca.helper',run)
    // Read only after the signature holds, so the number comes from Orca itself.
    const desktop=run('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw',contents+'/Info.plist'])
    const unsupported=hostKind(desktop)==='other'
    if(unsupported)notify(pendingText(desktop),desktop)
    stage='本地插件内容和权限'
    assert(inspected(JSON.parse(run(cli,['plugin','inspect',folder,'--json'])),folder))
    const valid=()=>process.ppid===owner&&process.connected===true&&currentInstall(folder,uid)
    assert(valid())
    return {home,profile,user,env,owner,valid,desktop,unsupported}
  }catch{notify('未接入，未通过'+stage+'核验。请保留原助手。');return null}
}
