// Same control channel as the original Swift owner. Only FD 3 selects menu
// mode. Never pass a socket path or inherit the host's pairing environment.
import {spawn} from 'node:child_process'
import fs from 'node:fs'
export const problem = code => Object.assign(new Error(code), { code })

export function reserveDirectory(dir) {
  // Darwin O_EXLOCK is flock(LOCK_EX) as part of open(2). libuv forwards
  // it to open. On other systems refuse instead of assuming a lock.
  if (process.platform !== 'darwin' || !process.getuid()) throw problem('unsafe')
  const f = fs.constants
  const privateDir = s => s.isDirectory() && s.uid===process.getuid() && (s.mode & 0o777)===0o700
  if (fs.realpathSync.native(dir)!==dir || !privateDir(fs.lstatSync(dir))) throw problem('unsafe')
  let fd
  try {
    fd=fs.openSync(dir, f.O_RDONLY|f.O_DIRECTORY|f.O_NOFOLLOW|f.O_NONBLOCK|0x20)
  } catch(e) {
    throw problem(['EAGAIN','EWOULDBLOCK'].includes(e.code)?'held':'unsafe')
  }
  let closed=false
  function valid(){
    if(closed)return false
    try {
      const a=fs.fstatSync(fd), b=fs.lstatSync(dir)
      return privateDir(a)&&privateDir(b)&&a.ino===b.ino&&a.dev===b.dev&&fs.realpathSync.native(dir)===dir
    } catch {return false}
  }
  if(!valid()){fs.closeSync(fd);throw problem('unsafe')}
  return { valid, release(){if(!closed){closed=true;fs.closeSync(fd)}} }
}

const ack=/^(?:READY [0-9]+|STATUS [0-9]+ (?:ok|health|version|offline|runtime|failed)|ISSUES [0-9]+ [a-z,]{1,40})$/
const rejection=/^FAIL (busy|binding|node|private|version|offline|runtime|failed|health)(?: ([a-z]{1,12}))?$/
export function startChild({node,entry,support,home,user,port},onLoss) {
  const proc=spawn(node,['--no-global-search-paths',entry],{
    cwd:support,env:{HOME:home,USER:user,LANG:'zh_CN.UTF-8',PATH:'/usr/bin:/bin:/usr/sbin:/sbin'},
    stdio:['ignore','ignore','ignore','pipe'],shell:false,detached:false
  })
  const fd=proc.stdio[3]
  let sequence=0, late=0, pending, stopped=false, ended=false, accepted=false, text='', closing
  function settle(error,line){
    if(!pending)return
    const p=pending;pending=undefined;clearTimeout(p.timer)
    if(error)p.reject(error)
    else p.resolve(line)
  }
  function next(timeout,checkId=0){
    if(stopped||ended||pending||!fd)return Promise.reject(problem('broken'))
    return new Promise((resolve,reject)=>{
      pending={resolve,reject,timer:setTimeout(()=>{
        late=checkId;settle(problem('timeout'))
      },timeout)}
    })
  }
  const done=new Promise(resolve=>{
    proc.once('close',()=>{
      ended=true;settle(problem('exit'));resolve()
      if(accepted&&!stopped)onLoss()
    })
  })
  proc.once('error',e=>settle(problem(e.code==='ENOENT'?'node':'failed')))
  fd?.on('error',()=>settle(problem('broken')))
  fd?.setEncoding('utf8')
  fd?.on('data',chunk=>{
    text+=chunk
    if((!pending&&!late)||text.length>96){settle(problem('protocol'));fd.destroy();return}
    if(!text.includes('\n'))return
    const line=text.slice(0,-1);text=''
    // A timed-out CHECK may finish later. Drain just that response and
    // keep the channel open so an active login is never dropped on delay.
    if(late){
      if(ack.test(line)&&line.startsWith('STATUS '+late+' '))late=0
      return
    }
    const fail=rejection.exec(line)
    if(fail){settle(Object.assign(problem(fail[1]),{detail:fail[2]||''}));return}
    if(!ack.test(line)){settle(problem('protocol'));return}
    settle(null,line)
  })
  const ready=next(28500)
  function signal(name) {
    // Never signal a looked-up PID or an already reaped child.
    if(!ended && proc.exitCode===null && proc.signalCode===null && proc.pid)proc.kill(name)
  }
  return {
    async ready(){
      if(await ready!=='READY '+port || ended || stopped)throw problem('protocol')
      accepted=true
    },
    async check(){
      if(!accepted||ended||stopped||!fd.writable||pending)throw problem('broken')
      if(late)throw problem('timeout')
      const n=++sequence, reply=next(16500,n)
      fd.write('CHECK '+n+'\n',e=>{if(e)settle(problem('broken'))})
      const s=await reply
      if(!s.startsWith('STATUS '+n+' '))throw problem('protocol')
      return s.split(' ')[2]
    },
    async issues(){
      if(!accepted||ended||stopped||!fd.writable||pending||late)throw problem('broken')
      const n=++sequence,reply=next(4000)
      fd.write('ISSUES '+n+'\n',e=>{if(e)settle(problem('broken'))})
      const s=await reply
      if(!s.startsWith('ISSUES '+n+' '))throw problem('protocol')
      const codes=s.split(' ')[2]
      return codes==='none'?[]:codes.split(',')
    },
    stop(){
      if(closing)return closing
      stopped=true;settle(problem('stopped'))
      fd?.destroy()
      if(ended)return done
      const grace=setTimeout(()=>signal('SIGTERM'),1000)
      const force=setTimeout(()=>signal('SIGKILL'),2400)
      closing=done.finally(()=>{clearTimeout(grace);clearTimeout(force)})
      return closing
    }
  }
}
