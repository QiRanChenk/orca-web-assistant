// For the official test/check runner only. Never imported by the production entries.
import type {Snapshot} from './protocol'
export const up:Snapshot={local:'online',edge:'online',relay:'ready',desktop:'ready',desired:true,owned:true,
 generation:'synthetic',epoch:2,revision:1,edgeAt:1}
export function example(patch:Partial<Snapshot>={}):Snapshot{return {...up,...patch}}
