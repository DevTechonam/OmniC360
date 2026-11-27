import { useEffect,useState,type FormEvent } from 'react';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ExternalLink, Inbox, MessageSquareText, Plus, RefreshCw, Search, X } from 'lucide-react';
import {TranscriptPanel} from './transcript';
import {CustomerPicker} from './customers';
import {customers} from '../../queries/customers';
import { omni } from '../../queries/omni';
import { ErrorBanner, labels, Pill, priorities, Source, stamp, statuses, type Scope } from './common';
function OpenTicketTab({scope,id}:{scope:Scope;id:number}){
 const href=`/tickets/${encodeURIComponent(scope.workspace)}/${encodeURIComponent(scope.env)}/${id}`;
 // A same-origin opener lets the browser copy the tab session. The ticket page disowns it on load.
 return <a className="ticket-tab-link" href={href} target="_blank" rel="opener" aria-label={`Open ticket ${id} in new tab`} onClick={e=>e.stopPropagation()}><ExternalLink size={14}/> Open in new tab</a>;
}
export function Queue({scope,name,environment,readOnly=false,initialTicket,contactFilter,clearContact}:{scope:Scope;name:string;environment:string;readOnly?:boolean;initialTicket?:number;contactFilter?:{id:number;name:string};clearContact?:()=>void}){
 const [input,setInput]=useState(''),[q,setQuery]=useState(''),[status,setStatus]=useState(''),[priority,setPriority]=useState(''),[offset,setOffset]=useState(0);
 const [selected,setSelected]=useState(initialTicket),[adding,setAdding]=useState(false);
 useEffect(()=>{const t=setTimeout(()=>{setQuery(input);setOffset(0);},220);return ()=>clearTimeout(t);},[input]);
 const list=useQuery(omni.list({input:{...scope,q,status:status as typeof statuses[number]||undefined,priority:priority as typeof priorities[number]||undefined,offset,customerContactId:contactFilter?.id}}));
 const qc=useQueryClient();
 const refresh=()=>Promise.all([qc.invalidateQueries({queryKey:omni.allQueues}),qc.invalidateQueries({queryKey:customers.key})]);
 return <><div className="heading"><div><h2>Escalation tickets</h2><p>{environment} · {readOnly?'Disabled · Read-only':'Current ticket queue'}</p></div><div className="actions"><button className="secondary icon" aria-label="Refresh tickets" onClick={()=>void list.refetch()}><RefreshCw size={15}/></button>{!readOnly&&<button className="primary" onClick={()=>setAdding(true)}><Plus size={16}/> New ticket</button>}</div></div>
 <section className="panel" aria-label="Escalation tickets"><div className="panel-title"><h2>Tickets</h2><span className="context">{name} / {environment}</span></div>{contactFilter&&<div className="filters customer-filter"><span>Customer contact: <b>{contactFilter.name}</b></span><button className="secondary" onClick={()=>{setOffset(0);clearContact?.();}}>Clear contact filter</button></div>}<div className="filters"><label className="search"><Search size={17}/><input aria-label="Search tickets" placeholder="Search by ticket ID, subject, or contact…" value={input} maxLength={160} onChange={e=>setInput(e.target.value)}/></label><select value={status} aria-label="Filter by status" onChange={e=>{setStatus(e.target.value);setOffset(0);}}><option value="">All statuses</option>{statuses.map(x=><option key={x} value={x}>{labels[x]}</option>)}</select><select value={priority} aria-label="Filter by priority" onChange={e=>{setPriority(e.target.value);setOffset(0);}}><option value="">All priorities</option>{priorities.map(x=><option key={x} value={x}>{labels[x]}</option>)}</select></div>
 {list.error?<div className="panel-error"><ErrorBanner error={list.error}/></div>:list.isPending?<div className="empty" role="status">Loading tickets…</div>:list.data?.items.length?<div className="table-scroll"><table><thead><tr><th scope="col">Ticket ID</th><th>Subject</th><th>Priority</th><th>Status</th><th>Source</th><th>Customer contact</th><th>Assignee</th><th>Updated</th><th aria-label="Ticket actions"/></tr></thead><tbody>{list.data.items.map(t=><tr key={t.id} onClick={()=>setSelected(t.id)}><td className="number-cell"><span className="ticket-id">{t.id}</span></td><td><button className="ticket-link" onClick={e=>{e.stopPropagation();setSelected(t.id);}}>{t.subject}</button></td><td><Pill value={t.priority}/></td><td><Pill value={t.status}/></td><td><Source value={t.source}/></td><td>{t.customerName??<span className="customer-unlinked">Unlinked</span>}</td><td>{t.assigneeName??'Unassigned'}</td><td className="no-wrap">{stamp(t.updatedAt)}</td><td><OpenTicketTab scope={scope} id={t.id}/></td></tr>)}</tbody></table></div>:<div className="empty"><Inbox size={28}/><b>{input||status||priority||contactFilter?'No matching tickets':'No tickets yet'}</b><span>{input||status||priority||contactFilter?'Try changing the filters.':`Escalations sent to ${environment} appear here.`}</span></div>}
 <footer className="table-foot"><span>{list.data?.items.length?`Showing ${offset+1}–${offset+list.data.items.length} of ${list.data.total}`:list.data?'0 tickets':'—'}</span><div><button className="secondary icon" aria-label="Previous page" disabled={!offset} onClick={()=>setOffset(x=>x-25)}><ArrowLeft size={15}/></button><button className="secondary icon" aria-label="Next page" disabled={!list.data||offset+25>=list.data.total} onClick={()=>setOffset(x=>x+25)}><ArrowRight size={15}/></button></div></footer></section>
 {selected&&<Detail key={selected} scope={scope} id={selected} close={()=>setSelected(undefined)} refresh={refresh} readOnly={readOnly}/>}
 {adding&&!readOnly&&<NewTicket scope={scope} close={()=>setAdding(false)} created={id=>{setAdding(false);void refresh();setSelected(id);}}/>}</>;
}
function Drawer({title,close,children,headerAction,wide=false,kicker='ESCALATIONS'}:{title:string;kicker?:string;close:()=>void;children:React.ReactNode;headerAction?:React.ReactNode;wide?:boolean}){return <dialog className={wide?'drawer ticket-detail-drawer':'drawer'} ref={d=>{if(d&&!d.open)d.showModal();}} onCancel={close} aria-labelledby="drawer-title"><header><div className="drawer-heading"><span className="eyebrow">{kicker}</span><h2 id="drawer-title">{title}</h2>{headerAction}</div><button className="secondary icon" aria-label="Close ticket" onClick={close}><X size={18}/></button></header><div className="drawer-body">{children}</div></dialog>}
function NewTicket({scope,close,created}:{scope:Scope;close:()=>void;created:(id:number)=>void}){
 const create=useMutation(omni.create);
 const settings=useQuery(omni.ticketSettings({input:{workspace:scope.workspace}}));
 const config=settings.data;
 const [customerContactId,setContact]=useState<number|undefined>();
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!config||!customerContactId)return;
  const f=new FormData(e.currentTarget),customFields:Record<string,string|number>={};
  for(const field of config.custom){const value=String(f.get(`custom-${field.key}`)??'').trim();if(value)customFields[field.key]=field.type==='number'?Number(value):value;}
  try{const reply=await create.mutateAsync({...scope,customerContactId,subject:String(f.get('subject')),description:String(f.get('description')),priority:f.get('priority') as typeof priorities[number],contact:String(f.get('contact')).trim()||undefined,customFields});created(reply.id);}catch{/* shown inline */}
 }
 return <Drawer title="Create escalation" close={close}>
  {settings.isPending&&<p role="status">Loading ticket fields…</p>}
  {settings.isError&&<><ErrorBanner error={settings.error}/><button className="secondary" onClick={()=>void settings.refetch()}>Retry</button></>}
  {config&&<form onSubmit={submit} className="form-stack"><ErrorBanner error={create.error}/>
   <label>{config.labels.subject}<input name="subject" required maxLength={160}/></label><label>{config.labels.description}<textarea name="description" rows={5} required maxLength={8000}/></label>
   <label>Priority<select name="priority" defaultValue="normal">{priorities.map(x=><option value={x} key={x}>{labels[x]}</option>)}</select></label><CustomerPicker scope={scope} value={customerContactId} onChange={setContact} required/>
   {config.custom.length>0&&<fieldset className="form-stack ticket-extra"><legend>Additional fields <small>(optional)</small></legend>{config.custom.map(d=><label key={d.key}>{d.label}{d.type==='dropdown'?<select name={`custom-${d.key}`} defaultValue=""><option value="">Select an option</option>{d.options?.map(option=><option key={option}>{option}</option>)}</select>:<input name={`custom-${d.key}`} type={d.type} step={d.type==='number'?'any':undefined} maxLength={d.type==='text'?2000:undefined}/>}</label>)}</fieldset>}
   <div><button className="primary" disabled={create.isPending||!customerContactId}>{create.isPending?'Creating…':'Create ticket'}</button></div></form>}
 </Drawer>;
}

export function Detail({scope,id,close,refresh,readOnly}:{scope:Scope;id:number;close?:()=>void;refresh?:()=>Promise<unknown>;readOnly:boolean}){
 const detail=useQuery({...omni.detail({input:{...scope,id}}),retry:(attempt,error)=>{
  const status=(error as {status?:number}).status;
  return attempt<3&&!(status&&status>=400&&status<500);
 }}),roster=useQuery(omni.assignees({input:scope}));
 const settings=useQuery(omni.ticketSettings({input:{workspace:scope.workspace}}));
 const save=useMutation(omni.update),note=useMutation(omni.note),respond=useMutation(omni.respond);const [body,setBody]=useState(''),[showTranscript,setShowTranscript]=useState(false);
 const t=detail.data,busy=save.isPending||note.isPending||respond.isPending;
 const firstResponse=t?.milestones.find(m=>m.kind==='response');
 async function recordResponse(){try{await respond.mutateAsync({...scope,id});await detail.refetch();}catch{/* shown below */}}
 async function update(value:{status?:typeof statuses[number];assigneeId?:string|null;customerContactId?:number}){note.reset();try{await save.mutateAsync({...scope,id,...value});await Promise.all([detail.refetch(),refresh?.()]);}catch{/* shown below */}}
 async function add(e:FormEvent){e.preventDefault();save.reset();try{await note.mutateAsync({...scope,id,body});setBody('');await Promise.all([detail.refetch(),refresh?.()]);}catch{/* shown below */}}
 const content=<>
  <ErrorBanner error={detail.error||roster.error||save.error||note.error||respond.error}/>
  {detail.isPending&&<p role="status">Loading ticket…</p>}
  {t&&<>
   <div className="ticket-detail-layout">
    <section className="ticket-fields-sidebar" aria-labelledby="ticket-fields-title">
     <h3 id="ticket-fields-title">Ticket fields</h3>
     <dl className="ticket-field-values">
      <div><dt>Ticket ID</dt><dd><span className="ticket-id">{t.id}</span></dd></div>
      <div><dt>Priority</dt><dd><Pill value={t.priority}/></dd></div>
      <div><dt>Source</dt><dd><Source value={t.source}/></dd></div>
     </dl>
     <div className="ticket-field-controls">
      <label>Status<select aria-label="Status" disabled={busy||readOnly} value={t.status} onChange={e=>void update({status:e.target.value as typeof statuses[number]})}>{statuses.map(x=><option value={x} key={x}>{labels[x]}</option>)}</select></label>
      <label>Assignee<select aria-label="Assignee" disabled={busy||readOnly||roster.isPending} value={t.assigneeId??''} onChange={e=>void update({assigneeId:e.target.value||null})}>
       <option value="">Unassigned</option>
       {t.assigneeId&&roster.data&&!roster.data.some(x=>x.id===t.assigneeId)&&<option value={t.assigneeId} disabled>Previous assignee (access removed)</option>}
       {roster.data?.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label>
     </div>
     <section className="ticket-field-group">
      <h4>Customer relationship</h4>
      <p className="body-text"><strong>{t.customer?.name??'Unlinked'}</strong>{t.customer?.email?` · ${t.customer.email}`:''}</p>
      {t.customer?.unverified&&<p className="field-subtitle">The integration could not identify this customer. Link a known contact below.</p>}
      {!readOnly&&<CustomerPicker scope={scope} value={t.customer?.id} current={t.customer} disabled={busy} onChange={customerContactId=>void update({customerContactId})}/>}
     </section>
     <dl className="ticket-field-values ticket-field-group">
      {t.contact&&<div><dt>Intake contact text</dt><dd>{t.contact}</dd></div>}
      <div><dt>External reference</dt><dd>{t.externalReference??'Not provided'}</dd></div>
      <div><dt>Received</dt><dd>{stamp(t.createdAt)}</dd></div>
     </dl>
     {t.customFields&&Object.keys(t.customFields).length>0&&<section className="ticket-field-group">
      <h4>Additional fields</h4>
      <dl className="ticket-field-values">{Object.entries(t.customFields).map(([key,value])=><div key={key}><dt>{settings.data?.custom.find(x=>x.key===key)?.label??key}</dt><dd>{value}</dd></div>)}</dl>
     </section>}
    </section>
    <div className="ticket-reading-column">
     <section className="detail-section">
      <h3>{settings.data?.labels.description??'Issue description'}</h3>
      <p className="body-text">{t.description}</p>
      {t.transcript&&<div className="transcript-entry"><button className="secondary" type="button" aria-haspopup="dialog" onClick={()=>setShowTranscript(true)}><MessageSquareText size={16}/> View transcript</button><span className="field-subtitle">{t.transcript.messages.length} messages</span></div>}
     </section>
     <section className="detail-section">
      <h3>First customer response</h3>
      {firstResponse?<p className="body-text">Recorded {stamp(firstResponse.createdAt)}</p>:<>
       <p className="body-text">{t.status==='resolved'||t.status==='closed'?'No response was recorded.':'Record this after responding to the customer. This does not send a message.'}</p>
       {!readOnly&&t.status!=='resolved'&&t.status!=='closed'&&<button className="secondary" disabled={busy} onClick={()=>void recordResponse()}>{respond.isPending?'Recording…':'Record first response'}</button>}
      </>}
     </section>
     <section className="detail-section">
      <h3>Internal activity</h3>
      {!readOnly&&<form onSubmit={add}><textarea aria-label="Internal note" rows={3} maxLength={4000} value={body} placeholder="Add a note for other operators…" onChange={e=>setBody(e.target.value)}/><button className="primary" disabled={busy||!body.trim()}>Add internal note</button></form>}
      <ol className="activity">{t.activity.map(x=><li key={x.id}><b>{x.actor}</b><time dateTime={x.createdAt}>{stamp(x.createdAt)}</time><p>{x.body}</p></li>)}</ol>
     </section>
    </div>
   </div>
   {showTranscript&&t.transcript&&<TranscriptPanel transcript={t.transcript} ticketId={t.id} besideDrawer={Boolean(close)} close={()=>setShowTranscript(false)}/>}
  </>}
 </>;
 const title=t?.subject??'Ticket details',kicker=t?settings.data?.labels.subject:undefined;
 return close?<Drawer wide title={title} kicker={kicker} close={close} headerAction={t&&<OpenTicketTab scope={scope} id={id}/>}>{content}</Drawer>:<article className="panel ticket-page-card"><header><span className="eyebrow">{kicker??'ESCALATION'} / {id}</span><h1>{title}</h1></header><div className="drawer-body">{content}</div></article>;
}
