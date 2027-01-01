import type {Adapter} from './controller.mjs'
import type {Desk} from './adapt.mjs'
export function production(notify?:(reason:string,host?:string)=>void,offer?:(desk:Desk|null)=>void):Adapter|null
