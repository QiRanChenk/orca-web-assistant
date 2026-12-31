import type {RuleOp,RulesView} from './protocol'
export interface Rulebook{view():RulesView;change(op:RuleOp):Promise<RulesView>}
export function rulebook(shared:string):Rulebook
