export type HostKind='tested'|'newer'|'other'
export function hostKind(version:unknown,tested?:string):HostKind
export function pendingText(version:unknown):string
