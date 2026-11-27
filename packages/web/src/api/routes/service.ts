import { and, desc, eq, lt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../database';
import { publicId } from '../database/numeric-ids';
import { serviceRevisions, ticketMilestones, tickets } from '../database/schema';
import { admin } from '../middleware/session';
import { envKey, requireEnvironment } from './environments';
import { day, defaults, minute, outcome, serviceSettings, type Section, type Settings } from '../services/service-policy';

const scope = z.object({workspace:z.string().min(1).max(100),env:envKey});
const within = (x:z.infer<typeof scope>)=>and(eq(serviceRevisions.workspace,x.workspace),eq(serviceRevisions.env,x.env));
const sections = Object.keys(defaults) as Section[];
const latest = (input:z.infer<typeof scope>,section:Section) => db.select().from(serviceRevisions)
 .where(and(within(input),eq(serviceRevisions.section,section))).orderBy(desc(serviceRevisions.id)).limit(1);
const settings = async (input:z.infer<typeof scope>) => {
 const rows=await Promise.all(sections.map(section=>latest(input,section)));
 return Object.fromEntries(sections.map((section,i)=>[section,rows[i][0]?.config??defaults[section]])) as Settings;
};
const dayKey=(ms:number)=>new Date(ms).toISOString().slice(0,10);

export const service = {
 settings:admin.input(scope).handler(async({context,input})=>{
  await requireEnvironment(context.actor,input.workspace,input.env);
  return settings(input);
 }),
 save:admin.input(z.object({scope,setting:serviceSettings})).handler(async({context,input})=>{
  const {scope,setting}=input;
  await requireEnvironment(context.actor,scope.workspace,scope.env,true);
  await db.insert(serviceRevisions).values({workspace:scope.workspace,env:scope.env,section:setting.section,config:setting.config,
   actor:context.actor.name,createdAt:new Date().toISOString()});
  return {ok:true};
 }),
 history:admin.input(scope.extend({before:z.number().int().positive().optional()})).handler(async({context,input})=>{
  await requireEnvironment(context.actor,input.workspace,input.env);
  const rows=await db.select({id:serviceRevisions.id,section:serviceRevisions.section,config:serviceRevisions.config,actor:serviceRevisions.actor,createdAt:serviceRevisions.createdAt})
   .from(serviceRevisions).where(and(within(input),input.before?lt(serviceRevisions.id,input.before):undefined)).orderBy(desc(serviceRevisions.id)).limit(26);
  return {items:rows.slice(0,25),next:rows.length>25?rows[24].id:null};
 }),
 report:admin.input(scope.extend({days:z.union([z.literal(7),z.literal(30),z.literal(90)])})).handler(async({context,input})=>{
  await requireEnvironment(context.actor,input.workspace,input.env);
  const range=and(eq(tickets.workspace,input.workspace),eq(tickets.env,input.env));
  const now=Date.now(),today=Math.floor(now/day)*day,from=today-(input.days-1)*day;
  const [current,revisions,rows,milestones]=await Promise.all([
   settings(input),
   db.select({config:serviceRevisions.config,createdAt:serviceRevisions.createdAt}).from(serviceRevisions)
    .where(and(within(input),eq(serviceRevisions.section,'sla'))).orderBy(desc(serviceRevisions.id)),
   db.select({id:tickets.id,publicId:tickets.publicId,subject:tickets.subject,priority:tickets.priority,createdAt:tickets.createdAt,status:tickets.status}).from(tickets).where(range),
   db.select({ticketId:ticketMilestones.ticketId,kind:ticketMilestones.kind,createdAt:ticketMilestones.createdAt}).from(ticketMilestones)
    .innerJoin(tickets,eq(tickets.id,ticketMilestones.ticketId)).where(range),
  ]);
  const events=new Map<string,Partial<Record<'response'|'resolution',number>>>();
  for(const e of milestones){const row=events.get(e.ticketId)??{};row[e.kind]=Date.parse(e.createdAt);events.set(e.ticketId,row);}
  const trend=Array.from({length:input.days},(_,i)=>({date:dayKey(from+i*day),opened:0,resolved:0}));
  const counts={response:{met:0,breached:0,pending:0},resolution:{met:0,breached:0,pending:0}};
  const alerts:{ticketId:number;subject:string;kind:'response'|'resolution';priority:typeof tickets.$inferSelect.priority;stage:'warning'|'breach';teams:string[];minutes:number}[]=[];
  let measured=0, totalTime=0, untracked=0, activeAlertCount=0;
  for(const ticket of rows){
   const start=Date.parse(ticket.createdAt),history=events.get(ticket.id),inRange=start>=from&&start<=now;
   const resolved=history?.resolution??null;
   if(inRange)trend[Math.floor((start-from)/day)].opened++;
   if(resolved!==null&&resolved>=from&&resolved<=now){trend[Math.floor((resolved-from)/day)].resolved++;measured++;totalTime+=(resolved-start)/minute;}
   const policy=revisions.find(r=>r.createdAt<=ticket.createdAt)?.config as Settings['sla']|undefined;
   if(!policy?.enabled){if(inRange)untracked++;continue;}
   const terminal=ticket.status==='resolved'||ticket.status==='closed';
   for(const kind of ['response','resolution'] as const){
    const finish=history?.[kind]??null;
    const result=outcome(start,now,finish,policy,kind);
    const missingResponse=kind==='response'&&finish===null&&resolved!==null;
    if(inRange)counts[kind][missingResponse?'breached':result.outcome]++;
    if(terminal||finish!==null||missingResponse)continue;
    const breached=result.outcome==='breached';
    const remaining=result.limit-result.elapsed;
    const teams=breached&&policy.breach==='escalate'?[...new Set(current.rules.rules.filter(r=>r.metric===kind&&(r.priority==='any'||r.priority===ticket.priority)&&r.delay<=-remaining).map(r=>r.team))]:[];
    if(!teams.length&&(!current.notifications.inApp||(!breached&&remaining>current.notifications.warning)))continue;
    activeAlertCount++;
    alerts.push({ticketId:publicId(ticket.publicId),subject:ticket.subject,kind,priority:ticket.priority,stage:breached?'breach':'warning',teams,minutes:Math.ceil(Math.abs(remaining))});
   }
  }
  alerts.sort((a,b)=>a.stage===b.stage?(a.stage==='breach'?b.minutes-a.minutes:a.minutes-b.minutes):a.stage==='breach'?-1:1);
  const {met,breached}=counts.resolution,assessed=met+breached;
  const allowed=Math.floor((assessed*current.slo.budget)/100+1e-9);
  return {generatedAt:new Date(now).toISOString(),trend,counts,untracked,mttr:measured?totalTime/measured:null,measured,
   slo:{...current.slo,assessed,achievement:assessed?met/assessed*100:null,used:breached,allowed},alerts:alerts.slice(0,25),activeAlertCount};
 }),
};
