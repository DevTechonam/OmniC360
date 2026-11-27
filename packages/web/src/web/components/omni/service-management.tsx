import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Bell, Clock3, GitBranch, History, Plus, Target, Trash2 } from 'lucide-react';
import type { ServiceSetting, Settings } from '../../../api/services/service-policy';
import { service } from '../../queries/service';
import { ErrorBanner, labels, stamp, type Scope } from './common';

const views = [
 ['sla','SLA Configuration',Clock3],['slo','SLO Management',Target],['rules','Escalation Rules',GitBranch],
 ['reports','Reports & Analytics',BarChart3],['notifications','Notification Settings',Bell],['audit','Audit & Configuration History',History],
] as const;
type View=typeof views[number][0];
const titles=Object.fromEntries(views.map(([key,label])=>[key,label]));
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const fmt=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
const percent=(n:number|null)=>n===null?'—':`${fmt.format(n)}%`;
const duration=(minutes:number|null)=>minutes===null?'—':minutes<60?`${fmt.format(minutes)} min`:`${fmt.format(minutes/60)} hr`;

export function ServiceManagement({scope,readOnly,environment,openTicket}:{scope:Scope;readOnly:boolean;environment:string;openTicket:(id:number)=>void}){
 const [view,setView]=useState<View>('sla');
 return <div className="service-management">
  <nav className="service-nav" aria-label="Service management sections">{views.map(([key,label,Icon])=><button type="button" className={`secondary ${view===key?'selected':''}`} key={key} aria-current={view===key?'page':undefined} onClick={()=>setView(key)}><Icon size={16} aria-hidden="true"/>{label}</button>)}</nav>
  {readOnly&&<p className="service-info">{environment} is disabled. Configuration and reports are read-only.</p>}
  {view==='reports'?<Reports scope={scope} openTicket={openTicket}/>:view==='audit'?<Audit scope={scope}/>:<Config key={view} scope={scope} view={view} readOnly={readOnly}/>}
 </div>;
}
function Config({scope,readOnly,view}:{scope:Scope;readOnly:boolean;view:ScheduleView}){
 const settings=useQuery(service.settings({input:scope}));
 return <section className="panel service-panel" aria-label={titles[view]}>
  <h2>{titles[view]}</h2>
  <ErrorBanner error={settings.error}/>{settings.isPending&&<p role="status">Loading configuration…</p>}
  {settings.isError&&<button className="secondary" onClick={()=>void settings.refetch()}>Retry</button>}
  {settings.data&&<Editor scope={scope} view={view} initial={settings.data} readOnly={readOnly}/>}
 </section>;
}
type ScheduleView=keyof Settings;
function Editor({scope,view,initial,readOnly}:{scope:Scope;view:ScheduleView;initial:Settings;readOnly:boolean}){
 const qc=useQueryClient(), save=useMutation(service.save);
 const [sla,setSla]=useState(initial.sla),[slo,setSlo]=useState(initial.slo),[rules,setRules]=useState(initial.rules.rules),[notice,setNotice]=useState(initial.notifications);
 const [saved,setSaved]=useState(false);
 const setting:ServiceSetting=view==='sla'?{section:view,config:sla}:view==='slo'?{section:view,config:slo}:view==='rules'?{section:view,config:{rules}}:{section:view,config:notice};
 const changeRule=(index:number,patch:Partial<Settings['rules']['rules'][number]>)=>{setSaved(false);setRules(prev=>prev.map((rule,i)=>i===index?{...rule,...patch}:rule));};
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();setSaved(false);
  try{await save.mutateAsync({scope,setting});await qc.invalidateQueries({queryKey:service.key});setSaved(true);}catch{/* inline */}
 }
 return <form className="service-form" onSubmit={submit} onChange={()=>setSaved(false)}>
  <ErrorBanner error={save.error}/>
  <fieldset disabled={readOnly||save.isPending}>
  {view==='sla'?<>
   <p className="service-help">The SLA starts when a ticket is received. Changes apply to new tickets only; existing tickets keep their original policy.</p>
   <label className="service-check"><input type="checkbox" checked={sla.enabled} onChange={e=>setSla({...sla,enabled:e.target.checked})}/> Measure SLA for new tickets</label>
   <div className="service-fields"><NumberField label="First response (minutes)" value={sla.response} min={1} max={525600} change={response=>setSla({...sla,response})}/><NumberField label="Resolution (minutes)" value={sla.resolution} min={1} max={525600} change={resolution=>setSla({...sla,resolution})}/></div>
   <p className="service-help">Operators record the first response after contacting the customer. Resolution is recorded when the ticket first enters Resolved or Closed.</p>
   <div className="service-fields"><label>Clock schedule<select value={sla.calendar} onChange={e=>setSla({...sla,calendar:e.target.value as Settings['sla']['calendar']})}><option value="always">24/7</option><option value="business">Business hours (UTC)</option></select></label>
   <label>Breach policy<select value={sla.breach} onChange={e=>setSla({...sla,breach:e.target.value as Settings['sla']['breach']})}><option value="flag">Flag overdue tickets</option><option value="escalate">Flag and match escalation rules</option></select></label></div>
   {sla.calendar==='business'&&<><fieldset className="service-days"><legend>Business days (UTC)</legend>{weekdays.map((name,i)=><label className="service-check" key={name}><input type="checkbox" checked={sla.days.includes(i)} onChange={e=>setSla({...sla,days:e.target.checked?[...sla.days,i].sort():sla.days.filter(x=>x!==i)})}/>{name}</label>)}</fieldset><div className="service-fields"><label>Business day starts (UTC)<input type="time" step={60} required value={sla.start} onChange={e=>setSla({...sla,start:e.target.value})}/></label><label>Business day ends (UTC)<input type="time" step={60} required value={sla.end} onChange={e=>setSla({...sla,end:e.target.value})}/></label></div></>}
  </>:view==='slo'?<>
   <p className="service-help">Set an internal target for on-time resolution. Reports compare the target and error budget with tickets whose resolution SLA has been met or breached.</p>
   <div className="service-fields"><NumberField label="On-time resolution target (%)" value={slo.target} min={1} max={100} step={0.01} change={target=>setSlo({...slo,target})}/><NumberField label="Acceptable error budget (%)" value={slo.budget} min={0} max={Number.isFinite(slo.target)?Math.max(0,Math.round((100-slo.target)*100)/100):99} step={0.01} change={budget=>setSlo({...slo,budget})}/></div>
   <p className="service-info">The budget cannot exceed 100% minus the target. A 99% target allows at most 1% missed resolutions.</p>
  </>:view==='rules'?<>
   <p className="service-help">Match outstanding breaches and route them to a named team in the escalation review list. The ticket’s SLA policy must allow rule matching. No automatic assignment or outbound delivery.</p>
   {!rules.length&&<p className="service-info">No escalation rules configured.</p>}
   {rules.map((rule,i)=><div className="service-rule" key={i}>
    <div className="service-rule-title"><h3>Rule {i+1}</h3><button className="secondary icon" type="button" aria-label={`Remove rule ${i+1}`} onClick={()=>{setRules(rules.filter((_,j)=>i!==j));setSaved(false);}}><Trash2 size={15}/></button></div>
    <div className="service-fields"><label>Breach type<select value={rule.metric} onChange={e=>changeRule(i,{metric:e.target.value as typeof rule.metric})}><option value="response">First response</option><option value="resolution">Resolution</option></select></label>
    <label>Ticket priority<select value={rule.priority} onChange={e=>changeRule(i,{priority:e.target.value as typeof rule.priority})}><option value="any">Any priority</option>{(['urgent','high','normal','low'] as const).map(p=><option value={p} key={p}>{labels[p]}</option>)}</select></label>
    <NumberField label="Minutes after breach" min={0} max={10080} value={rule.delay} change={delay=>changeRule(i,{delay})}/><label>Route to team<input required maxLength={80} value={rule.team} onChange={e=>changeRule(i,{team:e.target.value})} placeholder="e.g. Support lead"/></label></div>
   </div>)}
   <div><button className="secondary" type="button" disabled={rules.length>=10} onClick={()=>{setRules([...rules,{metric:'resolution',priority:'any',delay:0,team:''}]);setSaved(false);}}><Plus size={16}/> Add rule</button></div>
  </>:<>
   <p className="service-help">In-app alerts appear in Reports & Analytics. Email and SMS preferences are saved, but this preview does not send either.</p>
   <div className="service-channels">{(['inApp','email','sms'] as const).map((k,i)=><label className="service-check" key={k}><input type="checkbox" checked={notice[k]} onChange={e=>setNotice({...notice,[k]:e.target.checked})}/>{['In-app alerts','Email (settings only)','SMS (settings only)'][i]}</label>)}</div>
   <div className="service-fields"><NumberField label="Warn before breach (SLA minutes)" value={notice.warning} min={0} max={10080} change={warning=>setNotice({...notice,warning})}/></div>
   <p className="service-info">Set the warning to zero for overdue alerts only. Escalation matches remain visible even when in-app warnings are off.</p>
  </>}
  {!readOnly&&<div className="actions"><button className="primary" type="submit">{save.isPending?'Saving…':'Save configuration'}</button><span className="service-help" role="status">{saved?'Configuration saved.':''}</span></div>}
  </fieldset>
 </form>;
}
function NumberField({label,value,min,max,step=1,change}:{label:string;value:number;min:number;max:number;step?:number;change:(value:number)=>void}){
 return <label>{label}<input type="number" required value={Number.isNaN(value)?'':value} min={min} max={max} step={step} onChange={e=>change(e.target.valueAsNumber)}/></label>;
}
function Card({title,value,children}:{title:string;value:string;children:ReactNode}){
 return <article className="panel service-card"><h3>{title}</h3><strong>{value}</strong><p>{children}</p></article>;
}
function Reports({scope,openTicket}:{scope:Scope;openTicket:(id:number)=>void}){
 const [days,setDays]=useState<7|30|90>(30);
 const query=useQuery({...service.report({input:{...scope,days}}),refetchInterval:60_000});
 const r=query.data;
 return <section className="service-reports" aria-label="Reports & Analytics">
  <div className="service-report-head"><div><h2>Reports & Analytics</h2><p className="service-help">Includes today. Daily buckets use UTC.</p></div><div className="actions"><label>Report period <select value={days} onChange={e=>setDays(Number(e.target.value) as typeof days)}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label><button className="secondary" disabled={query.isFetching} onClick={()=>void query.refetch()}>{query.isFetching?'Refreshing…':'Refresh report'}</button></div></div>
  <ErrorBanner error={query.error}/>{query.isPending&&<div className="empty panel" role="status">Loading report…</div>}
  {r&&<><div className="service-cards">
   {(['response','resolution'] as const).map(kind=>{const c=r.counts[kind],total=c.met+c.breached;return <Card key={kind} title={kind==='response'?'First response SLA':'Resolution SLA'} value={percent(total?100*c.met/total:null)}>{c.met} met · {c.breached} missed · {c.pending} pending</Card>;})}
   <Card title="Resolution SLO" value={percent(r.slo.achievement)}>{r.slo.assessed?(r.slo.achievement!>=r.slo.target?'Target met. ':'Below target. '):'No assessed tickets. '}Target: {percent(r.slo.target)}. Error budget: {r.slo.used} of {r.slo.allowed} misses used ({percent(r.slo.budget)}).</Card>
   <Card title="Mean time to resolve (MTTR)" value={duration(r.mttr)}>{r.measured} recorded resolutions · elapsed time</Card>
  </div>
  <p className="service-info">SLA and SLO use tickets received in this period and exclude pending outcomes from the percentage. {r.untracked} received without an active SLA. MTTR uses first resolutions recorded in this period.</p>
  <section className="panel service-panel"><h3>Ticket trends</h3><p className="service-help"><span className="service-dot opened"/> Received <span className="service-dot resolved"/> First resolution · last {days} days</p>
  <Trend data={r.trend}/></section>
  <section className="panel service-panel"><h3>Active alerts & escalation review</h3><p className="service-help">Current outstanding SLA clocks across all dates. Evaluated when the report refreshes; no messages are sent.</p>
   {r.alerts.length?<><div className="table-scroll"><table className="service-table"><thead><tr><th>Ticket</th><th>Clock</th><th>State</th><th>Escalation team</th></tr></thead><tbody>{r.alerts.map(a=><tr key={`${a.ticketId}/${a.kind}`}><td><button className="ticket-link" onClick={()=>openTicket(a.ticketId)}>{a.subject}</button><small className="ticket-id">{a.ticketId}</small></td><td>{a.kind==='response'?'First response':'Resolution'}</td><td>{a.stage==='warning'?`${a.minutes} min left`:a.minutes?`${a.minutes} min overdue`:'Due now'}</td><td>{a.teams.join(', ')||'—'}</td></tr>)}</tbody></table></div><p className="service-help">Showing {r.alerts.length} of {r.activeAlertCount} active alerts.</p></>:<p className="service-info">No active alerts or matching escalations in this environment.</p>}
   <p className="service-help">Last calculated {stamp(r.generatedAt)}</p>
  </section></>}
 </section>;
}
function Trend({data}:{data:{date:string;opened:number;resolved:number}[]}){
 const peak=Math.max(1,...data.map(row=>Math.max(row.opened,row.resolved)));
 return <><div className="service-trend" aria-hidden="true">{data.map(d=><div key={d.date} title={`${d.date}: ${d.opened} received, ${d.resolved} first resolutions`}><span className="opened" style={{height:`${d.opened/peak*100}%`}}/><span className="resolved" style={{height:`${d.resolved/peak*100}%`}}/></div>)}</div>
 <div className="service-axis"><span>{data[0]?.date}</span><span>{data.at(-1)?.date}</span></div>
 <details className="service-trend-details"><summary>Daily counts</summary><div className="table-scroll"><table className="service-table"><thead><tr><th>Date (UTC)</th><th>Received</th><th>First resolutions</th></tr></thead><tbody>{data.map(d=><tr key={d.date}><td>{d.date}</td><td>{d.opened}</td><td>{d.resolved}</td></tr>)}</tbody></table></div></details></>;
}
function Audit({scope}:{scope:Scope}){
 const [cursors,setCursors]=useState<number[]>([]);
 const q=useQuery(service.history({input:{...scope,before:cursors.at(-1)}}));
 return <section className="panel service-panel" aria-label="Audit & Configuration History"><h2>Audit & Configuration History</h2><p className="service-help">Read-only revisions for SLA, SLO, escalation rules, and notifications in this environment.</p>
  <ErrorBanner error={q.error}/>{q.isPending&&<p role="status">Loading history…</p>}{q.isError&&<button className="secondary" onClick={()=>void q.refetch()}>Retry</button>}
  {q.data?.items.length?<><div className="table-scroll"><table className="service-table"><thead><tr><th>Saved at</th><th>Changed by</th><th>Configuration revision</th></tr></thead><tbody>{q.data.items.map(x=><tr key={x.id}><td><time dateTime={x.createdAt}>{stamp(x.createdAt)}</time></td><td>{x.actor}</td><td><details><summary>{titles[x.section]} · #{x.id}</summary><pre>{JSON.stringify(x.config,null,2)}</pre></details></td></tr>)}</tbody></table></div><div className="actions"><button className="secondary" disabled={!cursors.length} onClick={()=>setCursors(cursors.slice(0,-1))}>Newer</button><button className="secondary" disabled={!q.data.next} onClick={()=>q.data?.next&&setCursors([...cursors,q.data.next])}>Older</button></div></>:q.data?<p className="service-info">No configuration changes yet.</p>:null}
 </section>;
}
