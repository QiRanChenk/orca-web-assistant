import type {HostKind} from './host.mjs'
import type {AdaptState} from './adapt.mjs'
export const localText={
  checking:'检测中',starting:'启动中',stopping:'停止中',online:'在线',held:'目录占用',paused:'已暂停',
  waiting:'等候桌面',busy:'端口占用',offline:'桌面离线',version:'待适配',binding:'绑定异常',
  runtime:'需重新连接',dependency:'依赖异常',health:'响应异常',unresponsive:'探测超时',
  package:'应用不符',node:'缺少 Node 22',unsafe:'目录异常',storage:'偏好不可用',
  unavailable:'未接入',retry:'恢复中',failed:'启动失败'
}
export const desktopText={unknown:'检测中',ready:'就绪',offline:'离线',window:'窗口不可用',version:'待适配'}
export const relayText={unknown:'待核实',ready:'已连接',offline:'未连接',version:'待适配',disabled:'未启用'}
export const edgeText={unknown:'检测中',online:'可达',down:'不可达',invalid:'响应异常',version:'版本不符',disabled:'未启用'}
export interface Snapshot{
 generation:string;epoch:number;revision:number;desired:boolean;owned:boolean;edgeAt:number
 orca:string;host:HostKind;issues:string[];adapt:AdaptState
 local:keyof typeof localText;desktop:keyof typeof desktopText;relay:keyof typeof relayText;edge:keyof typeof edgeText
}
export type RuleList='words'|'starts'|'endings'
export interface RuleWord{text:string;on:boolean}
export interface RuleFile{id:string;name:string;at:number;why:string}
export interface RulesView{
 damaged:boolean;standard:boolean;words:RuleWord[];starts:RuleWord[];endings:RuleWord[]
 hidden:boolean;password:boolean;maxMB:number;blocked:(RuleFile&{fixed:boolean})[];released:RuleFile[]
}
export type RuleOp={kind:'add'|'remove';list:RuleList;text:string}|{kind:'toggle';list:RuleList;text:string;on:boolean}|
 {kind:'switch';name:'hidden'|'password';on:boolean}|{kind:'limit';mb:number}|{kind:'reset'}|{kind:'release'|'revoke';id:string}
export interface RuleReply{view:RulesView;refused:string}
export function available(s:Snapshot|null){
 return !!s && s.owned && s.local==='online' && s.desktop==='ready'
}
export function dependencies(s:Snapshot) {
 if(s.desktop!=='ready')return '桌面'+desktopText[s.desktop]
 if(s.edge==='disabled')return '桌面就绪'
 if(s.relay!=='ready')return '回源'+relayText[s.relay]
 return s.edge==='online'?'聊天依赖就绪':'桌面就绪'
}
export function summary(s:Snapshot){
 if(s.local==='unavailable')return s.host==='other'?'网页助手 · 待适配 Orca '+s.orca:'网页助手 · 未接入'
 const local=s.local==='held'?(s.desired?'待接管':'未接管'):localText[s.local]
 const trial=s.host==='newer'&&s.local==='online'?' · 新版本未完整验证':''
 if(s.edge==='disabled')return '本机'+local+' · '+dependencies(s)+trial
 return '本机'+local+' · 外网'+edgeText[s.edge]+' · '+dependencies(s)+trial
}
export function action(s:Snapshot){
 if(s.owned)return '停止本机'
 if(s.local==='held')return s.desired?'取消接管':'等待接管'
 if(s.desired&&['waiting','retry'].includes(s.local))return '暂停启动'
 return '启动本机'
}
export function canControl(s:Snapshot){
 return !['unavailable','checking','starting','stopping','storage'].includes(s.local)
}
export function wantsStop(s:Snapshot){
 return s.owned || (s.desired && ['held','waiting','retry'].includes(s.local))
}
declare module 'orca' {
 interface PluginRequests{
  'assistant.state':{output:Snapshot}
  'assistant.refresh':{output:Snapshot}
  'assistant.control':{input:{run:boolean;generation:string;epoch:number};output:Snapshot}
  'assistant.adapt':{input:{generation:string};output:Snapshot}
  'assistant.copy':{input:{generation:string};output:boolean}
  'assistant.rules':{output:RulesView}
  'assistant.rules.change':{input:{generation:string;op:RuleOp};output:RuleReply}
 }
 interface PluginPanelEvents{'assistant.changed':Snapshot}
}
