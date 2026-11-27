import { Headset, Bot, Phone, PencilLine } from 'lucide-react';
export const labels={dev:'Development',qa:'QA',prod:'Production',open:'Open',in_progress:'In progress',resolved:'Resolved',closed:'Closed',low:'Low',normal:'Normal',high:'High',urgent:'Urgent',chatbot:'Chatbot',ivr:'IVR',manual:'Manual'};
export const statuses=['open','in_progress','resolved','closed'] as const;
export const priorities=['low','normal','high','urgent'] as const;
export type Scope={workspace:string;env:string};
export type Environment={key:string;name:string;enabled:boolean};
export const roleNames={admin:'Admin',agent:'Agent',developer:'Developer',tester:'Tester'};
export type Role=keyof typeof roleNames;
export const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
export const stamp=(iso:string)=>new Date(iso).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
export function Brand(){return <div className="brand"><span className="brand-mark"><Headset size={21}/></span><div>OmniC360<small>SUPPORT OPERATIONS</small></div></div>}
export function ErrorBanner({error}:{error:unknown}){return error?<p className="error" role="alert">{error instanceof Error?error.message:'Something went wrong.'}</p>:null;}
export function Pill({value}:{value:typeof statuses[number]|typeof priorities[number]}){return <span className={`pill ${value}`}><span/>{labels[value]}</span>}
export function Source({value}:{value:'ivr'|'chatbot'|'manual'}){const Icon=value==='ivr'?Phone:value==='chatbot'?Bot:PencilLine;return <span className="source"><Icon size={14}/>{labels[value]}</span>}
