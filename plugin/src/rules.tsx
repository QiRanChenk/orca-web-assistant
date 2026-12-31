import {atom, Badge, Box, Button, Callout, Collapsible, Grid, IconButton, Input, plugin, read, Row, Select, Separator, set,
 Stack, Switch, Text} from 'orca'
import {external} from './contract.mjs'
import type {RuleFile,RuleList,RuleOp,RulesView,RuleWord} from './protocol'

const rules=atom<RulesView|null>(null)
const saving=atom(false)
const notice=atom<{text:string;good:boolean}|null>(null)
const resetting=atom(false)
const drafts:Record<RuleList,ReturnType<typeof atom<string>>>={words:atom(''),starts:atom(''),endings:atom('')}
const everything=atom(false)
let turn=0

export async function loadRules(signal?:AbortSignal){
 const mine=++turn
 try{
  const v=await plugin.request('assistant.rules',undefined,signal?{signal}:undefined)
  if(mine===turn&&!signal?.aborted)set(rules,v)
 }catch{if(mine===turn&&!signal?.aborted)set(notice,{text:'读不到文件规则，请点右上角重新检测。',good:false})}
}
async function change(generation:string,op:RuleOp,done:string){
 if(read(saving))return false
 set(saving,true);set(notice,null);turn++
 try{
  const {view,refused}=await plugin.request('assistant.rules.change',{generation,op})
  set(rules,view);set(notice,refused?{text:refused,good:false}:{text:done,good:true})
  return !refused
 }catch{set(notice,{text:'没有保存，请点右上角重新检测后再试。',good:false});return false}
 finally{set(saving,false)}
}
const KEEP=external?'已保存，本机和外网都已生效。':'已保存，已经生效。'
const LISTS:{list:RuleList;title:string;help:string;hint:string;show:(t:string)=>string}[]=[
 {list:'words',title:'名字里含这些字就拦',help:'出现在文件名或文件夹名的任意位置都算，不分大小写。词里的空格，也会匹配下划线、横线和连着写。',hint:'例如 合同底稿',show:t=>t},
 {list:'starts',title:'名字用这些词开头就拦',help:'要是整个词，后面接空格、点、横线、下划线，或者到此为止。',hint:'例如 draft',show:t=>t},
 {list:'endings',title:'这些后缀就拦',help:'只写后缀，不用写点。',hint:'例如 db',show:t=>'.'+t}
]
const SIZES=[10,20,50,100,200,500,1024]
const size=(mb:number)=>mb>=1024?'1 GB（最大）':mb+' MB'
const when=(at:number)=>new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const KEPT=[
 '登录、选中的助手和收回权限',
 '只能打开允许的目录，不能跳到别的位置',
 '快捷方式、多处共用的文件，以及别人能改的文件',
 '密钥、凭据目录和系统目录，.env、.pem 这类密钥文件',
 '内容里有真实私钥、平台密钥或登录令牌',
 '压缩包里想写到包外的路径',
 '单个文件超过 1 GB'
]
function Words({list,title,help,hint,show,rows,busy,save}:typeof LISTS[number]&{rows:RuleWord[];busy:boolean;save:(op:RuleOp,done:string)=>Promise<boolean>}){
 const text=read(drafts[list]),on=rows.filter(r=>r.on).length
 const add=async()=>{const t=read(drafts[list]).trim();if(t&&await save({kind:'add',list,text:t},KEEP))set(drafts[list],'')}
 return <Collapsible title={title+'（'+on+(on<rows.length?' / '+rows.length:'')+'）'}>
  <Stack gap="sm">
   <Text size="sm" muted>{help}</Text>
   <Row gap="sm" align="end" wrap>
    <Input label={'添加到「'+title+'」'} labelHidden placeholder={hint} maxLength={40} value={text} disabled={busy} onChange={v=>set(drafts[list],v)} onSubmit={add}/>
    <Button variant="outline" icon="add" disabled={busy||!text.trim()} onPress={add}>添加</Button>
   </Row>
   {rows.length?<Box maxHeight={264} scroll="y"><Grid minItemWidth="sm" gap="xs">
    {rows.map(r=><Row key={r.text} justify="between" align="center" gap="xs">
     <Switch label={show(r.text)} checked={r.on} disabled={busy} onChange={v=>{void save({kind:'toggle',list,text:r.text,on:v},KEEP)}}/>
     <IconButton icon="close" size="xs" variant="ghost" label={'删掉「'+show(r.text)+'」'} disabled={busy} onPress={()=>save({kind:'remove',list,text:r.text},'已删掉「'+show(r.text)+'」。')}/>
    </Row>)}
   </Grid></Box>:<Text size="sm" muted>列表是空的，这一项不拦任何文件。</Text>}
  </Stack>
 </Collapsible>
}
function FileRow({file,children}:{file:RuleFile;children?:unknown}){
 return <Row justify="between" align="center" gap="sm">
  <Box grow minWidth={0} gap="none">
   <Text size="sm" weight="medium" truncate>{file.name}</Text>
   <Text size="xs" muted>{when(file.at)+' · '+file.why}</Text>
  </Box>
  <Box shrink={false}>{children as never}</Box>
 </Row>
}
export function Rules({generation}:{generation:string}){
 const v=read(rules),busy=read(saving),said=read(notice)
 const save=(op:RuleOp,done:string)=>change(generation,op,done)
 const shown=v?(read(everything)?v.blocked:v.blocked.slice(0,4)):[]
 return <Box background="card" border radius="md" padding="md" gap="md">
  <Stack gap="xs">
   <Row justify="between" wrap>
    <Text weight="semibold">文件拦截规则</Text>
    {v?<Badge tone={v.damaged?'warning':v.standard?'neutral':'accent'}>{v.damaged?'规则文件损坏':v.standard?'默认规则':'已自定义'}</Badge>:null}
   </Row>
   <Text size="sm" muted>{'决定网页能打开、下载哪些文件。只能在这台 Mac 上改，保存后'+(external?'本机和外网':'')+'马上生效。'}</Text>
  </Stack>
  {v?.damaged?<Callout tone="warning">规则文件读不出来，现在按默认规则拦截，放行记录也不算数。改任意一项或恢复默认，就会重新生成。</Callout>:null}
  {said?<Callout tone={said.good?'success':'warning'}>{said.text}</Callout>:null}
  {!v?<Text size="sm" muted>正在读取规则。</Text>:<Stack gap="md">
   <Stack gap="sm">
    <Text size="sm" weight="semibold">最近被拦的文件</Text>
    {v.blocked.length?shown.map(f=><FileRow key={f.id+f.name} file={f}>
     {f.fixed?<Text size="xs" muted>不能放行</Text>:<Button size="sm" variant="outline" disabled={busy} onPress={()=>save({kind:'release',id:f.id},'已放行「'+f.name+'」。内容一改就失效。')}>放行</Button>}
    </FileRow>):<Text size="sm" muted>还没有。助手交付的文件被拦下后会列在这里。</Text>}
    {v.blocked.length>4?<Row><Button size="sm" variant="ghost" onPress={()=>set(everything,!read(everything))}>{read(everything)?'收起':'全部 '+v.blocked.length+' 个'}</Button></Row>:null}
   </Stack>
   {v.released.length?<Stack gap="sm">
    <Text size="sm" weight="semibold">已放行的文件</Text>
    <Text size="xs" muted>只认当时的内容，文件一改就要重新放行。</Text>
    {v.released.map(f=><FileRow key={f.id} file={f}>
     <Button size="sm" variant="outline" disabled={busy} onPress={()=>save({kind:'revoke',id:f.id},'已撤销「'+f.name+'」的放行。')}>撤销</Button>
    </FileRow>)}
   </Stack>:null}
   <Separator/>
   {LISTS.map(x=><Words key={x.list} {...x} rows={v[x.list]} busy={busy} save={save}/>)}
   <Switch label="拦隐藏文件（名字以点或波浪号开头）" checked={v.hidden} disabled={busy} onChange={on=>{void save({kind:'switch',name:'hidden',on},on?'已打开，隐藏文件会被拦。':'已关闭，隐藏文件不再拦。')}}/>
   <Switch label="拦疑似密码的内容（写着“密码：xxxx”）" checked={v.password} disabled={busy} onChange={on=>{void save({kind:'switch',name:'password',on},on?'已打开，写着密码的文件会被拦。':'已关闭，写着密码的文件不再拦。')}}/>
   <Select label="单个文件最大" value={String(v.maxMB)} disabled={busy}
    options={[...new Set([...SIZES,v.maxMB])].sort((a,b)=>a-b).map(n=>({value:String(n),label:size(n)}))}
    onChange={x=>{void save({kind:'limit',mb:Number(x)},'已保存，超过 '+size(Number(x)).replace('（最大）','')+' 的文件会被拦。')}}/>
   <Collapsible title="始终保护，不能关闭">
    <Stack gap="xs">
     {KEPT.map(t=><Text key={t} size="sm" muted>{'· '+t}</Text>)}
     <Text size="sm" muted>放行单个文件也绕不过这些。另外，内容里有疑似密钥字段或证书、文档带宏或内嵌文件时总会先拦下，可以单独放行。</Text>
    </Stack>
   </Collapsible>
   {read(resetting)?<Stack gap="sm">
    <Callout tone="warning">会丢掉你对关键词、后缀、开关和大小的改动。已放行的文件不受影响。</Callout>
    <Row gap="sm" wrap>
     <Button variant="outline" onPress={()=>set(resetting,false)}>取消</Button>
     <Button tone="danger" disabled={busy} onPress={async()=>{if(await save({kind:'reset'},'已恢复默认规则。'))set(resetting,false)}}>确认恢复</Button>
    </Row>
   </Stack>:<Row><Button variant="outline" icon="refresh" disabled={busy||v.standard&&!v.damaged} onPress={()=>set(resetting,true)}>恢复默认</Button></Row>}
  </Stack>}
 </Box>
}
