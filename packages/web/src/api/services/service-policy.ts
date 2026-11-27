import { z } from 'zod';

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const minutes = z.number().int().min(1).max(525600);
const metric = z.enum(['response', 'resolution']);
export const serviceSettings = z.discriminatedUnion('section', [
 z.object({section:z.literal('sla'),config:z.object({enabled:z.boolean(),response:minutes,resolution:minutes,
  calendar:z.enum(['always','business']),days:z.array(z.number().int().min(0).max(6)).min(1).max(7),start:clockTime,end:clockTime,
  breach:z.enum(['flag','escalate']),
 }).refine(v=>v.calendar==='always'||v.start<v.end,{message:'Business hours must end after they start (UTC).',path:['end']})}),
 z.object({section:z.literal('slo'),config:z.object({target:z.number().min(1).max(100).multipleOf(0.01),budget:z.number().min(0).max(99).multipleOf(0.01)}).refine(v=>v.budget<=100-v.target+1e-8,{message:'Error budget cannot exceed 100% minus the performance target.',path:['budget']})}),
 z.object({section:z.literal('rules'),config:z.object({rules:z.array(z.object({
  metric, priority:z.enum(['any','urgent','high','normal','low']), delay:z.number().int().min(0).max(10080), team:z.string().trim().min(1).max(80),
 })).max(10)})}),
 z.object({section:z.literal('notifications'),config:z.object({inApp:z.boolean(),email:z.boolean(),sms:z.boolean(),warning:z.number().int().min(0).max(10080)})}),
]);
export type ServiceSetting = z.infer<typeof serviceSettings>;
export type Section = ServiceSetting['section'];
export type Settings = {[K in Section]:Extract<ServiceSetting,{section:K}>['config']};
export const defaults:Settings = {
 sla:{enabled:false,response:60,resolution:480,calendar:'always',days:[1,2,3,4,5],start:'09:00',end:'17:00',breach:'flag'},
 slo:{target:99,budget:1},rules:{rules:[]},notifications:{inApp:true,email:false,sms:false,warning:30},
};
export const minute=60_000, day=1440*minute;
const at=(time:string)=>{const [h,m]=time.split(':').map(Number);return h*60+m;};

// UTC weekly schedule, half-open intervals. Skip full weeks for old tickets.
export function serviceMinutes(from:number,to:number,policy:Settings['sla']){
 if(to<=from)return 0;
 if(policy.calendar==='always')return (to-from)/minute;
 const start=at(policy.start),end=at(policy.end),days=new Set(policy.days);
 const boundary=Math.floor(from/day)*day;
 const weeks=Math.floor((to-from)/(7*day));
 let total=weeks*days.size*(end-start);
 const remainder=from+weeks*7*day;
 for(let cursor=boundary+weeks*7*day;cursor<to;cursor+=day){
  if(!days.has(new Date(cursor).getUTCDay()))continue;
  total+=Math.max(0,Math.min(to,cursor+end*minute)-Math.max(remainder,cursor+start*minute))/minute;
 }
 return total;
}
export function outcome(start:number,now:number,finish:number|null,policy:Settings['sla'],kind:'response'|'resolution'):{elapsed:number;limit:number;outcome:'met'|'pending'|'breached'}{
 const elapsed=serviceMinutes(start,finish??now,policy),limit=policy[kind];
 return {elapsed,limit,outcome:finish!==null?(elapsed<=limit?'met':'breached'):(elapsed>=limit?'breached':'pending')};
}
