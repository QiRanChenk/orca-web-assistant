import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomBytes} from 'node:crypto'
import {execFile} from 'node:child_process'
import https from 'node:https'
import {version,bundleTree,loopback,external} from './contract.mjs'
import {problem} from './channel.mjs'
import {hostKind} from './host.mjs'

export function runFile(bin,args,env,signal,input=null,timeout=5000) {
  return new Promise((resolve,reject)=>{
    const child=execFile(bin,args,{encoding:'utf8',maxBuffer:512*1024,timeout,env,signal,shell:false},
      (err,out)=>err?reject(problem('unavailable')):resolve(out.trim()))
    child.stdin?.on('error',()=>{})
    child.stdin?.end(input??undefined)
  })
}
function safeFile(p,dir=false) {
  const s=fs.lstatSync(p)
  if((dir?!s.isDirectory():!s.isFile()||s.nlink!==1)||s.uid!==process.getuid()||(s.mode&0o022)||s.isSymbolicLink())
    throw problem('package')
  return s
}
export function digestTree(base) {
  if(fs.realpathSync.native(base)!==base)throw problem('package')
  const files=[]
  let bytes=0
  function walk(current){
    safeFile(current,true)
    for(const name of fs.readdirSync(current)){
      const f=path.join(current,name)
      if(fs.lstatSync(f).isDirectory()){walk(f);continue}
      bytes+=safeFile(f).size
      if(bytes>16*1024*1024||files.length>=64)throw problem('package')
      files.push([path.relative(base,f),createHash('sha256').update(fs.readFileSync(f)).digest('hex')])
    }
  }
  walk(base)
  files.sort(([a],[b])=>a<b?-1:a>b?1:0)
  return createHash('sha256').update(JSON.stringify(files)).digest('hex')
}

export async function verifyBundle(bundle,env,signal) {
  try {
    if(digestTree(bundle)!==bundleTree)throw problem('package')
    await runFile('/usr/bin/codesign',['--verify','--deep','--strict',bundle],env,signal,null,8500)
    const service=path.join(bundle,'Contents/Resources/Service')
    const release=JSON.parse(fs.readFileSync(path.join(service,'release.json'),'utf8'))
    if(release.version!==version||(release.publicOrigin&&release.publicOrigin+'/')!==external||
      'http://127.0.0.1:'+release.port+'/'!==loopback||release.storage!=='__OWA_STORAGE_LOCAL__')throw problem('package')
    return path.join(service,'start.cjs')
  } catch {throw problem('package')}
}

export function desktopHealth(data,parent){
  const a=data?.app,r=data?.runtime
  if(data?.target?.kind!=='local'||!a?.running||a.pid!==parent||!r?.reachable||!r.runtimeId)return 'offline'
  // A newer patch release goes on to the service's own read-only self-check.
  if(hostKind(r.appVersion)==='other')return 'version'
  if(a.desktopWindowStatus!=='available')return 'window'
  return r.state==='ready'?'ready':'offline'
}

// Anonymous and direct. No ambient browser state, auth redirect, CLI token,
// query supplied by the web page or fallback to a local handler.
export function anonymousHello(origin,signal,request=https.request) {
  return new Promise(resolve=>{
    const payload='{"action":"hello"}'
    let done=false
    function finish(result){
      if(done)return
      done=true
      clearTimeout(timer)
      resolve(result)
    }
    let req
    const timer=setTimeout(()=>{finish('down');req?.destroy()},5000)
    try {
      const endpoint=new URL('/api',origin)
      req=request(endpoint,{
        agent:false,method:'POST',signal,rejectUnauthorized:true,minVersion:'TLSv1.2',
        headers:{'Content-Type':'application/json',Origin:endpoint.origin,'X-Orca-Tab':randomBytes(32).toString('base64url'),
          'Content-Length':Buffer.byteLength(payload),Connection:'close'}
      },res=>{
        res.on('error',()=>finish('down'))
        if(res.statusCode!==200||res.headers.location||res.headers['set-cookie']||
           !/^application\/json\b/.test(res.headers['content-type']||'')){
          finish('invalid');res.destroy();return
        }
        let buf=''
        res.setEncoding('utf8')
        res.on('data',x=>{buf+=x;if(buf.length>1024){finish('invalid');res.destroy()}})
        res.on('end',()=>{
          try {
            const v=JSON.parse(buf)
            if(!res.complete||v.entry!=='public'||v.active!==false||v.until!==0)return finish('invalid')
            if(v.version!==version||res.headers['x-orca-version']!==version)return finish('version')
            finish('online')
          }catch{finish('invalid')}
        })
      })
      req.on('error',()=>finish('down'));req.end(payload)
    }catch{finish('down')}
  })
}
