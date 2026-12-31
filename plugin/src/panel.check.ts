import {defineCheck} from 'orca/testing'
import {example} from './samples'
import type {Snapshot} from './protocol'
function scenario(patch:Partial<Snapshot>,theme:'light'|'dark'='light'){
 return {theme,requests:{'assistant.state':()=>example(patch)}}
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
 '版本变化':scenario({desktop:'version',local:'version',owned:false}),
 '原程序断联':scenario({local:'unresponsive'}),
 '离线检查保护':{}
})
