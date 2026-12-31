import type {RulesView} from './protocol'
declare const rules:{DEFAULTS:Pick<RulesView,'words'|'starts'|'endings'|'hidden'|'password'|'maxMB'>;valid(d:unknown):boolean}
export = rules
