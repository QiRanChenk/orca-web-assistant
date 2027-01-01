import {desktopVersion} from './contract.mjs'
// 签名、团队和应用标识另行严格核验。这里只判断版本号是否需要自检或适配。
const parts=v=>/^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(typeof v==='string'?v:'')?.slice(1).map(Number)
export function hostKind(v,tested=desktopVersion){
  if(v===tested)return 'tested'
  const a=parts(v),b=parts(tested)
  return a&&b&&a[0]===b[0]&&a[1]===b[1]&&a[2]>b[2]?'newer':'other'
}
export const pendingText=v=>'Orca 已更新到 '+(parts(v)?v:'其他版本')+'，网页助手待适配。'
