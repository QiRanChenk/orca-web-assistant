import type {Adapter} from './controller.mjs'
export function production(notify?:(reason:string,host?:string)=>void):Adapter|null
