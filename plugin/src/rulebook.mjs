// 文件规则的唯一写入处。只由面板里的操作触发，网页服务只读。
// rules.cjs 在构建时从 service/lib 复制过来，两边用同一份默认值和格式检查。
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import rules from './rules.cjs'
import {problem,reserveDirectory} from './channel.mjs'

const {FILE,BLOCKED,LISTS,SWITCHES,TOP,DEFAULTS,fold,wording,valid,initial,isDefault,load,blocked,active}=rules
const keys=(o,...names)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k))
const no=text=>Object.assign(problem('refused'),{text})

function privateDir(dir){
  if(!fs.existsSync(dir))fs.mkdirSync(dir,{mode:0o700})
  const s=fs.lstatSync(dir)
  if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)||fs.realpathSync.native(dir)!==dir)throw problem('unsafe')
}
export function rulebook(shared){
  const dir=path.join(shared,'文件规则')
  const recent=d=>BLOCKED.flatMap(name=>blocked(dir,name)).sort((a,b)=>b.at-a.at)
    .filter((r,i,all)=>active(d,r)&&all.findIndex(x=>x.hash===r.hash&&x.name===r.name)===i&&!d.released.some(f=>f.hash===r.hash&&f.size===r.size))
  function view(){
    const {rules:d,state}=load(dir)
    const row=r=>({id:r.hash,name:r.name,at:r.at,why:r.why})
    return {damaged:state==='damaged',standard:isDefault(d),...Object.fromEntries([...LISTS,...SWITCHES,'maxMB'].map(k=>[k,d[k]])),
      blocked:recent(d).slice(0,20).map(r=>({...row(r),fixed:r.fixed})),released:[...d.released].sort((a,b)=>b.at-a.at).map(row)}
  }
  // 每次操作都在锁内基于磁盘上的最新内容修改，两个面板同时保存也不会互相覆盖。
  function apply(d,op){
    const list=LISTS.includes(op?.list)?d[op.list]:null
    const spot=()=>list.findIndex(r=>r.text===op.text)
    if(op?.kind==='add'&&keys(op,'kind','list','text')&&list){
      const text=wording(op.list,op.text)
      if(!text)throw no(op.list==='endings'?'后缀只能用字母、数字、横线或下划线，最多 24 个字。':'请填 1 到 40 个字，不能含斜杠、引号或尖括号。')
      if(list.some(r=>fold(r.text)===fold(text)))throw no('“'+text+'”已经在列表里。')
      if(list.length>=300)throw no('这个列表最多 300 项，请先删掉不用的。')
      list.unshift({text,on:true})
    }else if(op?.kind==='toggle'&&keys(op,'kind','list','text','on')&&list&&typeof op.on==='boolean'){
      const r=list[spot()];if(!r)throw no('这一项已经被删掉，列表已刷新。')
      r.on=op.on
    }else if(op?.kind==='remove'&&keys(op,'kind','list','text')&&list){
      const i=spot();if(i>=0)list.splice(i,1)
    }else if(op?.kind==='switch'&&keys(op,'kind','name','on')&&SWITCHES.includes(op.name)&&typeof op.on==='boolean')d[op.name]=op.on
    else if(op?.kind==='limit'&&keys(op,'kind','mb')){
      if(!Number.isSafeInteger(op.mb)||op.mb<1||op.mb>TOP)throw no('大小上限请填 1 到 1024 之间的整数，单位 MB。')
      d.maxMB=op.mb
    }else if(op?.kind==='reset'&&keys(op,'kind'))Object.assign(d,structuredClone(DEFAULTS))
    else if(op?.kind==='release'&&keys(op,'kind','id')){
      if(d.released.some(f=>f.hash===op.id))return
      const r=recent(d).find(x=>x.hash===op.id&&!x.fixed)
      if(!r||recent(d).some(x=>x.hash===op.id&&x.fixed))throw no('这份文件不能放行，或已不在列表里。')
      if(d.released.length>=200)throw no('最多放行 200 个文件，请先撤销不用的。')
      d.released.push({hash:r.hash,size:r.size,name:r.name,at:Date.now(),why:r.why})
    }else if(op?.kind==='revoke'&&keys(op,'kind','id'))d.released=d.released.filter(f=>f.hash!==op.id)
    else throw problem('invalid')
  }
  async function locked(work){
    privateDir(shared);privateDir(dir)
    for(let n=0;;n++){
      let lock
      try{lock=reserveDirectory(dir)}catch(e){
        if(e.code!=='held'||n>=60)throw e
        await new Promise(r=>setTimeout(r,25+Math.random()*25));continue
      }
      try{return work(lock)}finally{lock.release()}
    }
  }
  function store(d){
    // 先写临时文件并落盘，再整体替换。中途断电时旧文件仍完整。
    if(!valid(d))throw problem('invalid')
    const temp=path.join(dir,'.'+randomUUID())
    try{
      const fd=fs.openSync(temp,'wx',0o600)
      try{fs.writeFileSync(fd,JSON.stringify(d,null,1));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
      fs.renameSync(temp,path.join(dir,FILE))
    }catch(e){try{fs.unlinkSync(temp)}catch{}throw e}
  }
  return {
    view,
    async change(op){
      await locked(lock=>{
        const {rules:now}=load(dir),d=structuredClone(now)
        apply(d,op)
        if(!lock.valid())throw problem('unsafe')
        store({...initial(),...d,revision:randomUUID()})
      })
      return view()
    }
  }
}
