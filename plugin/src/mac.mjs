import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {problem,reserveDirectory,startChild} from './channel.mjs'
import {verifyBundle,runFile,desktopHealth,anonymousHello} from './probes.mjs'
import {external,loopback} from './contract.mjs'
import {rulebook} from './rulebook.mjs'
import {desk} from './adapt.mjs'

import {verifyOrigin,cli} from './identity.mjs'
const node='/opt/homebrew/opt/node@22/bin/node'
const label='__OWA_LAUNCH_LABEL__'
const folder=path.resolve(fileURLToPath(new URL('../',import.meta.url)))

export function production(notify,offer=()=>{}){
    const identity=verifyOrigin(folder,notify)
    if(!identity)return null
    const {home,user,env,profile,owner:parent,valid,desktop:hostVersion}=identity
    const shared=path.join(home,'Library/Application Support')
    const support=path.join(shared,'__OWA_STORAGE_LOCAL__')
    // Needs the verified signature and install location, but not a supported version.
    offer(desk({cli,env,profile,folder:path.join(shared,'__OWA_STORAGE_RECEIPTS__'),valid}))
    if(identity.unsupported)return null
    const book=rulebook(path.join(shared,'__OWA_STORAGE_RECEIPTS__'))
    const bundle=path.join(home,'Applications/Orca 网页助手.app')
    return {
      hostVersion,
      rules:{view:()=>{if(!valid())throw problem('unsafe');return book.view()},change:async op=>{if(!valid())throw problem('unsafe');return book.change(op)}},
      acquire:()=>{if(!valid())throw problem('unsafe');return reserveDirectory(support)},
      async verify(signal){
        const entry=await verifyBundle(bundle,env,signal)
        try {
          const s=fs.statSync(node)
          if(!valid()||!s.isFile()||s.mode&0o002||!/^v22\./.test(await runFile(node,['--version'],env,signal)))throw problem('node')
        } catch {throw problem('node')}
        return entry
      },
      launch(entry,onLoss){
        if(entry!==path.join(bundle,'Contents/Resources/Service/start.cjs')||!valid())throw problem('unsafe')
        return startChild({node,entry,support,home,user,port:Number(new URL(loopback).port)},onLoss)
      },
      async desktop(signal){
        const raw=await runFile(cli,['status','--environment','local','--json'],{...env,ORCA_USER_DATA_PATH:profile},signal,null,6500)
        const d=JSON.parse(raw)
        return d.ok && valid() ? desktopHealth(d.result,parent) : 'offline'
      },
      async relay(signal){
        if(!external)return 'disabled'
        // Read two readiness indicators. Never invoke any launchctl action.
        const f=path.join(shared,'__OWA_STORAGE_EXTERNAL__/process.state')
        const s=fs.lstatSync(f)
        if(!s.isFile()||s.uid!==process.getuid()||s.size>128||(s.mode&0o077)||fs.realpathSync.native(f)!==f)return 'unknown'
        const result=await runFile('/bin/launchctl',['list',label],env,signal)
        const id=/"PID"\s*=\s*([1-9][0-9]*);/.exec(result)?.[1]
        if(!id)return 'offline'
        const cmd=await runFile('/bin/ps',['-p',id,'-o','command='],env,signal)
        if(!cmd.endsWith(' -I -B '+path.join(bundle,'Contents/Resources/Service/supervise.py')))return 'unknown'
        const state=fs.readFileSync(f,'utf8')
        return state==='online'?'ready':state==='version'?'version':'offline'
      },
      probe:signal=>external?anonymousHello(external,signal):Promise.resolve('disabled'),
      // The host components API has no clipboard writer. The sole operation
      // uses stdin with one immutable URL, never reads the clipboard.
      copy:signal=>{if(!external||!valid())throw problem('unsafe');return runFile('/usr/bin/pbcopy',[],env,signal,external,2000)}
    }
}
