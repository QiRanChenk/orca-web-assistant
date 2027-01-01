// For the official test/check runner only. Never imported by the production entries.
import type {RulesView,Snapshot} from './protocol'
import rules from './rules.cjs'
export const up:Snapshot={local:'online',edge:'online',relay:'ready',desktop:'ready',desired:true,owned:true,
 generation:'synthetic',epoch:2,revision:1,edgeAt:1,orca:'__OWA_ORCA_VERSION__',host:'tested',issues:[],adapt:'off'}
export function example(patch:Partial<Snapshot>={}):Snapshot{return {...up,...patch}}
const {words,starts,endings,hidden,password,maxMB}=rules.DEFAULTS
// 面板测试和截图用的合成规则，文件名全部自编。
export function sampleRules(patch:Partial<RulesView>={}):RulesView{
 return {damaged:false,standard:true,words,starts,endings,hidden,password,maxMB,blocked:[],released:[],...structuredClone(patch)}
}
const day=(h:number,m:number)=>new Date(2027,0,4,h,m).getTime()
export const listed:Partial<RulesView>={
 blocked:[
  {id:'a'.repeat(64),name:'示例备份方案.pdf',at:day(10,42),why:'文件名含“备份”',fixed:false},
  {id:'b'.repeat(64),name:'示例设备说明.txt',at:day(10,15),why:'内容里有疑似密码的文字',fixed:false},
  {id:'c'.repeat(64),name:'示例接口.md',at:day(9,30),why:'内容里有真实私钥、平台密钥或登录令牌',fixed:true}],
 released:[{id:'d'.repeat(64),name:'示例证书封面.png',at:day(9,5),why:'文件名含“证书”'}]
}
