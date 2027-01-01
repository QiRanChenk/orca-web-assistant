import {atom, Badge, Box, Button, Callout, Heading, IconButton, plugin, read, Row, set,
 shell, Stack, Text, type PanelContext} from 'orca'
import {loopback,external,version,revision} from './contract.mjs'
import {action,available,canControl,desktopText,edgeText,localText,relayText,wantsStop,type Snapshot} from './protocol'
import {Rules,loadRules} from './rules'
import {pendingText} from './host.mjs'
import {issueText} from './issues.mjs'

const state=atom<Snapshot|null>(null)
const retired=atom<string[]>([])
const busy=atom(false)
const confirmStop=atom(false)
const feedback=atom('')
function accept(s:Snapshot){
 const last=read(state)
 if(read(retired).includes(s.generation))return
 if(last&&last.generation!==s.generation){
  set(retired,[...read(retired).slice(-15),last.generation]);set(confirmStop,false);set(feedback,'')
 }else if(last&&s.revision<last.revision)return
 if(!s.owned)set(confirmStop,false)
 set(state,s)
}
export function setup(ctx:PanelContext){
 ctx.subscriptions.push(plugin.on('assistant.changed',s=>{accept(s);if(s.local!=='unavailable')void loadRules(ctx.signal)}))
 void plugin.request('assistant.state',undefined,{signal:ctx.signal}).then(s=>{
  if(ctx.signal.aborted)return
  accept(s);if(s.local!=='unavailable')void loadRules(ctx.signal)
 }).catch(()=>{if(!ctx.signal.aborted)set(feedback,'后台没有响应，请重新检测。')})
}
async function run(kind:'refresh'|'control'|'copy'){
 if(read(busy))return
 const s=read(state)
 if(!s&&kind!=='refresh')return
 if(kind==='control'&&s?.owned&&!read(confirmStop)){set(confirmStop,true);return}
 set(busy,true);set(confirmStop,false);set(feedback,'')
 try{
  if(kind==='copy'){
   const ok=await plugin.request('assistant.copy',{generation:s!.generation})
   set(feedback,ok?'已复制外网地址。':'复制失败，请手动复制下方地址。')
  }else if(kind==='refresh'){accept(await plugin.request('assistant.refresh'));void loadRules()}
  else accept(await plugin.request('assistant.control',{generation:s!.generation,epoch:s!.epoch,run:!wantsStop(s!)}))
 }catch{
  set(feedback,kind==='copy'?'无法复制，请手动复制外网地址。':'操作未确认，请重新检测后再试。')
 }finally{set(busy,false)}
}
async function adapt(){
 const s=read(state)
 if(read(busy)||!s)return
 set(busy,true);set(feedback,'')
 try{
  const next=await plugin.request('assistant.adapt',{generation:s.generation});accept(next)
  set(feedback,next.adapt==='sent'?'已提交，处理中。':adaptNote[next.adapt]??'')
 }catch{set(feedback,'没有提交。请确认 Orca 已就绪后再试。')}
 finally{set(busy,false)}
}
const adaptNote:Partial<Record<Snapshot['adapt'],string>>={sending:'正在提交。',sent:'已提交，处理中。',
 failed:'提交没有成功，请在 Orca 的自动化里检查后再试。',unknown:'提交结果不明，请先在 Orca 的自动化里核对，避免重复。',again:'之前提交过，仍未适配完成。需要时可以再提交一次。'}
function Adapt({s}:{s:Snapshot}){
 const done=s.adapt==='sent',sending=s.adapt==='sending'
 return <Box background="card" border radius="md" padding="md" gap="sm">
  <Row justify="between" wrap><Text weight="semibold">适配 Orca {s.orca}</Text>
   {done||sending?<Badge tone="accent">{done?'已提交，处理中':'提交中'}</Badge>:null}</Row>
  {s.issues.length?<Text size="sm" muted>{'未通过：'+s.issues.map(k=>issueText[k]??k).join('、')}</Text>:null}
  <Text size="sm" muted>{adaptNote[s.adapt]??'提交后由你指定的助手处理。只发送版本号和未通过的项目，不含会话和登录信息。'}</Text>
  {done||sending?null:<Row><Button icon="play" disabled={read(busy)} onPress={adapt}>{s.adapt==='idle'?'开始适配':'再次提交'}</Button></Row>}
 </Box>
}
async function open(local:boolean){
 const s=read(state)
 if(read(busy)||!s||s.local==='unavailable'||(local&&!available(s)))return
 // Keep the URL call in the original press. No timer, background launch, or queued open.
 try{
  const outcome=shell.openExternal(local?loopback:external)
  set(busy,true)
  const r=await outcome
  set(feedback,r.opened?'':r.reason==='cancelled'?'已取消打开网页。':'请在可见的 Orca 窗口中确认打开。')
 }catch{set(feedback,'无法打开网页，请检查默认浏览器。')}
 finally{set(busy,false)}
}
function advice(s:Snapshot){
 switch(s.local){
  case 'held':return s.desired?'等待目录锁释放。若原助手仍在运行，请先保存草稿并等待收发完成，再退出原助手。':'其他程序持有目录锁，已取消自动接管。'
  case 'busy':return '端口已被占用，未访问占用者。释放后再启动。'
  case 'unsafe':return '请核查原助手的数据目录和访问权限。'
  case 'package':return '请保留原签名应用并核对修订版本。'
  case 'node':return '本机服务需要原有的 Node 22。'
  case 'storage':return '无法读取自动启动偏好，未启动服务。'
  case 'unavailable':return s.host==='other'?pendingText(s.orca):'未通过宿主核验，请保留原助手并查看插件日志。'
  case 'failed':return '已停止重试。请检查运行环境后启动。'
  case 'unresponsive':return '未收到回复，保留原进程。请先保存草稿。'
  case 'runtime':return '桌面进程已更换。请先保存草稿，再停止并启动本机服务。'
  case 'version':return pendingText(s.orca)
  case 'binding':return '请核对原有的登录绑定。'
  case 'health':return '网页探测失败，等待下次检查。'
  case 'offline':case 'waiting':return '请保持 Orca 桌面窗口可用。'
  case 'paused':return '下次打开 Orca 时仍会暂停。'
  case 'retry':return '正在尝试恢复本机服务。'
  default:return '仅此 Mac 可访问。'
 }
}
export default function Panel(){
 const s=read(state), pending=read(busy)
 const up=available(s)
 const ext=s?.edge==='online'
 const noHost=!s||s.local==='unavailable'
 const deps=s?.desktop==='ready'&&s?.relay==='ready'
 const problem=s?.desktop==='version'||s?.local==='version'?pendingText(s.orca):
  !deps?'依赖尚未就绪，网页可达也可能无法聊天。':
  ext?'聊天依赖就绪，实际收发需本人登录。':'入口尚未核实，请检查网络。'
 return <Stack gap="md">
  <Row justify="between" align="center">
   <Heading>网页助手</Heading>
   <IconButton icon="refresh" label="重新检测" variant="ghost" disabled={pending} onPress={()=>run('refresh')}/>
  </Row>
  <Box background="card" border radius="md" padding="md" gap="sm">
   <Row justify="between" wrap>
    <Text weight="semibold">本机直连</Text>
    <Badge tone={up?'success':!s||s.local==='paused'?'neutral':'warning'}>{s?localText[s.local]:'检测中'}</Badge>
   </Row>
   <Text size="sm" muted>{s?advice(s):'正在获取状态。'}</Text>
   {s?.host==='newer'&&s.local==='online'?<Callout tone="warning">{'Orca '+s.orca+' 是新版本，未完整验证。停用的操作会在网页里说明。'}</Callout>:null}
   {read(confirmStop)&&s?.owned?<Stack gap="sm">
    <Callout tone="warning">停止会断开本机登录。请先保存草稿和附件，等待收发完成。{external?'外网不受此操作影响。':''}</Callout>
    <Row gap="sm" wrap>
     <Button variant="outline" onPress={()=>set(confirmStop,false)}>取消</Button>
     <Button tone="danger" disabled={pending} onPress={()=>run('control')}>确认停止</Button>
    </Row>
   </Stack>:<Row gap="sm" wrap>
    <Button icon="open-external" disabled={!up||pending} onPress={()=>open(true)}>打开本机</Button>
    <Button variant="outline" icon={s&&wantsStop(s)?'pause':'play'} disabled={!s||!canControl(s)||pending} onPress={()=>run('control')}>{s?action(s):'启动本机'}</Button>
   </Row>}
  </Box>
  {s&&s.adapt!=='off'&&s.host!=='tested'?<Adapt s={s}/>:null}
  {external?<Box background="card" border radius="md" padding="md" gap="sm">
   <Row justify="between" wrap>
    <Text weight="semibold">外网入口</Text>
    <Badge tone={ext?'success':!s||s.edge==='unknown'?'neutral':'warning'}>{s?edgeText[s.edge]:'检测中'}</Badge>
   </Row>
   <Text size="sm" muted>{external}</Text>
   {s?.edgeAt?<Text size="sm" muted>{'上次检测 '+new Date(s.edgeAt).toLocaleTimeString('zh-CN',{hour12:false})}</Text>:null}
   <Row gap="sm" wrap>
    <Button icon="open-external" disabled={noHost||pending} onPress={()=>open(false)}>打开外网</Button>
    <Button variant="outline" icon="copy" disabled={noHost||pending} onPress={()=>run('copy')}>复制地址</Button>
   </Row>
   <Text size="sm" weight="medium">{'桌面'+desktopText[s?.desktop??'unknown']+' · 回源'+relayText[s?.relay??'unknown']}</Text>
   <Text muted size="sm">{problem}</Text>
  </Box>:null}
  {read(feedback)?<Callout tone={read(feedback)==='已复制外网地址。'?'success':'warning'}>{read(feedback)}</Callout>:null}
  {noHost?null:<Rules generation={s.generation}/>}
  <Text size="sm" muted>{'网页 '+version+' · 修订 '+revision+(external?' · 外网独立运行':'')}</Text>
 </Stack>
}
