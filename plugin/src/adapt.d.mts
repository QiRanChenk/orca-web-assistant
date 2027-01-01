import type {Snapshot} from './protocol'
export type AdaptState='off'|'idle'|'sending'|'sent'|'again'|'failed'|'unknown'
export interface AdaptRecord{orca:string;web:string;at:number;by:'auto'|'person';state:'sending'|'sent'|'failed'|'unknown'}
export interface Desk{ready():Promise<boolean>;submit(body:unknown):Promise<'sent'|'failed'|'unknown'>}
type Facts=Pick<Snapshot,'orca'|'host'|'local'|'relay'|'issues'>
export const FILE:string
export const issueText:Record<string,string>
export function request(s:Facts,by:'auto'|'person',at?:number):{format:number;by:string;at:string;orca:{verified:string;installed:string};web:string;plugin:string;stopped:boolean;issues:string[]}
export function stopped(s:Facts):boolean
export function allowed(s:Facts,record:AdaptRecord|null,by:'auto'|'person',now?:number):boolean
export function stateOf(s:Facts,record:AdaptRecord|null,now?:number):AdaptState
export function desk(o:{cli:string;env:object;profile:string;folder:string;valid:()=>boolean;id?:string;run?:unknown}):Desk|null
