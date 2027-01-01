import type {AdaptRecord,Desk} from './adapt.mjs'
import type { RuleOp, RulesView, Snapshot } from './protocol'
export interface Adapter {
 hostVersion?:string
 acquire():{valid:()=>boolean;release:()=>void}
 verify(signal:AbortSignal):Promise<string>
 launch(entry:string, onLoss:()=>void):{ready():Promise<void>;check():Promise<string>;issues?():Promise<string[]>;stop():Promise<void>}
 desktop(signal:AbortSignal):Promise<Snapshot['desktop']>
 relay(signal:AbortSignal):Promise<Snapshot['relay']>
 probe(signal:AbortSignal):Promise<Snapshot['edge']>
 copy(signal:AbortSignal):Promise<unknown>
 rules:{view():RulesView;change(op:RuleOp):Promise<RulesView>}
}
export interface Help{desk:Desk|null;pause?:number;store:{get():Promise<unknown>;set(r:AdaptRecord):Promise<unknown>}}
export class Controller{
 constructor(adapter:Adapter|null, publish:(s:Snapshot)=>void, host?:string, help?:Help|null)
 snapshot():Snapshot
 boot(desired:boolean|null):void
 control(run:boolean,before?:(s:Snapshot)=>Promise<void>):Promise<Snapshot>
 refresh():Promise<Snapshot>
 close():Promise<void>
 copy():Promise<boolean>
 openHelp():Promise<void>
 adapt(by:'auto'|'person'):Promise<Snapshot>
 rules():RulesView
 changeRules(op:RuleOp):Promise<{view:RulesView;refused:string}>
}
