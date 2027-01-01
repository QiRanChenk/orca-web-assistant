import {defineCheck} from 'orca/testing'
import {example,listed,sampleRules} from './samples'
import type {RulesView,Snapshot} from './protocol'
function scenario(patch:Partial<Snapshot>,theme:'light'|'dark'='light',rules:Partial<RulesView>={}){
 return {theme,requests:{'assistant.state':()=>example(patch),'assistant.rules':()=>sampleRules(rules)}}
}
export default defineCheck({
 '双端就绪':scenario({}),
 '深色双端':scenario({},'dark'),
 '等待原程序退出':scenario({local:'held',owned:false}),
 '暂停本机':scenario({local:'paused',owned:false,desired:false}),
 '入口在线桌面离线':scenario({desktop:'window',local:'offline'},'dark'),
 '外网暂不可达':scenario({edge:'down',relay:'offline'}),
 '端口占用':scenario({local:'busy',owned:false}),
 '签名不符':scenario({local:'package',owned:false}),
 '版本变化':scenario({desktop:'version',local:'version',owned:false,orca:'1.5.0',host:'other'}),
 '升级后未适配':scenario({desktop:'unknown',local:'unavailable',owned:false,orca:'1.5.0',host:'other'}),
 '新版本试用':scenario({orca:'1.4.330',host:'newer',adapt:'idle',issues:['send','new']}),
 '已提交适配':scenario({desktop:'unknown',local:'unavailable',owned:false,orca:'1.5.0',host:'other',adapt:'sent',issues:['version']},'dark'),
 '适配结果不明':scenario({local:'version',owned:false,orca:'1.4.330',host:'newer',adapt:'unknown',issues:['history']}),
 '原程序断联':scenario({local:'unresponsive'}),
 '文件规则':scenario({},'dark',listed),
 '文件规则浅色':scenario({},'light',{...listed,standard:false}),
 '规则文件损坏':scenario({},'dark',{damaged:true}),
 '离线检查保护':{}
})
