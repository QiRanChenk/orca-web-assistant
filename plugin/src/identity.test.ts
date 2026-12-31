import {assert,test} from 'orca/testing'
import {workerKind,installBoundary,inspected} from './identity.mjs'

const root='/Applications/Orca.app/Contents'
const app=root+'/MacOS/Orca'
const helper=root+'/Frameworks/Orca Helper.app/Contents/MacOS/Orca Helper'
const bun=root+'/Resources/runtime/bun-aot/orca-runtime'
const js=root+'/Resources/app.asar.unpacked/out/main/plugin-host-entry.js'
const b={platform:'darwin',uid:502,childUid:502,ownerUid:502,ownerPid:122,ppid:122,connected:true,
 ipc:true,ownerExec:app,childExec:bun,exec:bun,bun:true,entry:'normalized',command:bun+' --orca-internal-child plugin-host-entry'}
test('compiled child requires the signed-path launch contract, exact OS role and active IPC, independent of normalized argv',()=>{
 assert.equal(workerKind(b),'bun')
 for(const patch of [{platform:'linux'},{uid:0},{ownerUid:0},{childUid:501},{ppid:1},{ownerPid:4},{ownerExec:bun},
  {ownerExec:app+'.test'},{childExec:'/usr/bin/bun'},{exec:'/tmp/orca-runtime'},{bun:false},{ipc:false},{connected:false},
  {command:b.command+' other'},{command:bun+' --orca-internal-child run-script'},{command:bun+' plugin-host-entry'},
  {command:'plugin-host-entry'},{command:'env '+b.command},{command:app+' '+js}]){
  assert.equal(workerKind({...b,...patch}),null)
 }
})
test('Electron accepts only packaged plugin entry points of the same parent and account',()=>{
 for(const exe of [helper,app]){
  const f={...b,exec:exe,childExec:exe,entry:js,bun:false,command:exe+' --max-semi-space-size=4 '+js}
  assert.equal(workerKind(f),'electron')
  assert.equal(workerKind({...f,command:exe+' '+js}),'electron')
  for(const patch of [{childExec:bun},{ownerExec:helper},{exec:app+'.other'},{entry:'/tmp/plugin-host-entry.js'},
    {entry:js+'.backup'},{command:exe+' '+js+' extra'},{command:exe+' --inspect '+js},{bun:true},{connected:false},{ipc:false}])
    assert.equal(workerKind({...f,...patch}),null)
 }
})
const home='/Users/Test',profile=home+'/Library/Application Support/orca'
const contentHash='d'.repeat(64),folder=profile+'/plugins/local.__OWA_PLUGIN_ID__/'+contentHash
test('only the local account, default profile and exact non-dev install directory qualify',()=>{
 const v={home,account:home,profile,folder}
 assert.equal(installBoundary(v),true)
 for(const patch of [{home:'/Users/Other'},{account:'/Users/Other'},{profile:profile+'-lab'},{folder:folder+'/src'},
  {folder:folder.replace('/plugins/local.','/plugins/other.')},{folder:folder.slice(0,-1)},{folder:folder.replace(contentHash,'G'.repeat(64))},
  {profile:'/private/tmp/test'},{folder:'/private/tmp/'+contentHash}])
  assert.equal(installBoundary({...v,...patch}),false)
})
test('offline inspect must agree on version, directory hash and unchanged grants',()=>{
 const grants={execution:'trusted-worker',capabilities:[{kind:'storage:own'}],contributions:['panels','commands','statusBarItems'].map(kind=>({kind}))}
 const plugin={pluginKey:'local.__OWA_PLUGIN_ID__',version:'__OWA_PLUGIN_VERSION__',needsApproval:true,grants}
 const result={valid:true,path:folder,contentHash,plugin}
 assert.equal(inspected({ok:true,result},folder),true)
 for(const patch of [{valid:false},{path:folder+'-other'},{contentHash:'a'.repeat(64)},
  {plugin:{...plugin,version:'1.1.0'}},{plugin:{...plugin,version:'1.1.1'}},{plugin:{...plugin,version:'1.1.2'}},{plugin:{...plugin,version:'1.1.3'}},{plugin:{...plugin,version:'1.1.4'}},{plugin:{...plugin,version:'1.1.5'}},{plugin:{...plugin,version:'1.1.6'}},{plugin:{...plugin,version:'1.1.7'}},{plugin:{...plugin,version:'1.1.8'}},{plugin:{...plugin,version:'1.2.0'}},{plugin:{...plugin,pluginKey:'local.web-helper-lab'}},
  {plugin:{...plugin,grants:{...grants,capabilities:[...grants.capabilities,{kind:'workspace:read'}]}}},
  {plugin:{...plugin,grants:{...grants,contributions:[]}}}])
  assert.equal(inspected({ok:true,result:{...result,...patch}},folder),false)
})
