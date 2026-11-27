import {useState,type FormEvent} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ListChecks,Plus,SlidersHorizontal} from 'lucide-react';
import {omni} from '../../queries/omni';
import {ErrorBanner} from './common';

type FieldType='text'|'number'|'date'|'dropdown';
const typeLabels={text:'Text',number:'Number',date:'Date',dropdown:'Dropdown'};
const suggestKey=(label:string)=>label.toLowerCase().trim().replace(/[^a-z0-9]+/g,'_').replace(/^[^a-z]+|_+$/g,'').slice(0,40);

function DefaultLabels({workspace,labels,notice,refresh}:{workspace:string;labels:{subject:string;description:string};notice:(s:string)=>void;refresh:()=>Promise<void>}){
 const save=useMutation(omni.setTicketLabels);
 const [subject,setSubject]=useState(labels.subject),[description,setDescription]=useState(labels.description);
 async function submit(e:FormEvent){e.preventDefault();notice('');try{
  const result=await save.mutateAsync({workspace,subject,description});setSubject(result.subject);setDescription(result.description);
  await refresh();notice('Default labels saved.');
 }catch{/* shown inline */}}
 return <section className="panel field-panel"><div className="panel-title"><h2>Default fields</h2><span className="context">Required on every ticket</span></div><form className="form-stack field-form" onSubmit={submit}><ErrorBanner error={save.error}/><div className="field-grid"><label>Subject label<input value={subject} onChange={e=>setSubject(e.target.value)} required maxLength={80}/><small>API key: <code>subject</code></small></label><label>Issue description label<input value={description} onChange={e=>setDescription(e.target.value)} required maxLength={80}/><small>API key: <code>description</code></small></label></div><div><button className="primary" disabled={save.isPending||!subject.trim()||!description.trim()||(subject.trim()===labels.subject&&description.trim()===labels.description)}>{save.isPending?'Saving…':'Save default labels'}</button></div></form></section>;
}

function AddField({workspace,added,cancel}:{workspace:string;added:()=>Promise<void>;cancel:()=>void}){
 const add=useMutation(omni.addTicketField);
 const [label,setLabel]=useState(''),[key,setKey]=useState<string|null>(null),[type,setType]=useState<FieldType>('text');
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=new FormData(e.currentTarget);
  try{await add.mutateAsync({workspace,label,key:key??suggestKey(label),type,options:type==='dropdown'?String(data.get('options')).split('\n').map(s=>s.trim()).filter(Boolean):[]});await added();}catch{/* shown inline */}
 }
 return <form onSubmit={submit} className="form-stack field-form field-add" aria-label="Add custom field"><h3>New custom field</h3><ErrorBanner error={add.error}/><div className="field-grid"><label>Field label<input value={label} onChange={e=>setLabel(e.target.value)} placeholder="e.g., Account tier" required maxLength={80}/></label><label>Field type<select value={type} onChange={e=>setType(e.target.value as FieldType)}>{Object.entries(typeLabels).map(([value,name])=><option value={value} key={value}>{name}</option>)}</select></label></div><label>Field key<input value={key??suggestKey(label)} onChange={e=>setKey(e.target.value)} placeholder="e.g., account_tier" required pattern="[a-z][a-z0-9_]{0,39}" maxLength={40}/><small>Used by integrations. Start with a letter; use lowercase letters, numbers and underscores.</small></label>{type==='dropdown'&&<label>Dropdown choices<textarea name="options" rows={4} required maxLength={3030} placeholder={'Standard\nPremium'}/><small>Enter 2–30 unique choices, one per line.</small></label>}<div className="actions"><button className="primary" disabled={add.isPending}>{add.isPending?'Adding…':'Add field'}</button><button type="button" className="secondary" onClick={cancel} disabled={add.isPending}>Cancel</button></div></form>;
}

export function TicketFields({workspace,name}:{workspace:string;name:string}){
 const config=omni.ticketSettings({input:{workspace}}),settings=useQuery(config),qc=useQueryClient();
 const [adding,setAdding]=useState(false),[notice,setNotice]=useState('');
 const refresh=()=>qc.invalidateQueries({queryKey:config.queryKey});
 return <><div className="heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Custom Actions</h1><p>Configure ticket field labels and additional fields for your team.</p></div></div>
 <div className="team-summary"><span className="team-icon"><SlidersHorizontal size={19}/></span><div><strong>{name}</strong><p>Field settings apply to all environments in this workspace.</p></div></div>
 {notice&&<p className="notice" role="status">{notice}</p>}
 <ErrorBanner error={settings.error}/>{settings.isError&&<button className="secondary" onClick={()=>void settings.refetch()}>Retry</button>}{settings.isPending&&<div className="panel empty" role="status">Loading ticket fields…</div>}
 {settings.data&&<div className="field-panels"><DefaultLabels workspace={workspace} labels={settings.data.labels} notice={setNotice} refresh={refresh}/><section className="panel field-panel"><div className="panel-title"><div><h2>Custom fields</h2><p className="field-subtitle">Optional fields for new tickets.</p></div><button className="secondary" disabled={adding||settings.data.custom.length>=50} onClick={()=>{setNotice('');setAdding(true);}}><Plus size={15}/> Add custom field</button></div>
 {adding&&<AddField workspace={workspace} cancel={()=>setAdding(false)} added={async()=>{setAdding(false);await refresh();setNotice('Custom field added.');}}/>}
 {settings.data.custom.length?<div className="table-scroll field-table"><table><thead><tr><th>Label</th><th>Field key</th><th>Type</th><th>Dropdown choices</th></tr></thead><tbody>{settings.data.custom.map(d=><tr key={d.key}><td><strong>{d.label}</strong></td><td><code>{d.key}</code></td><td>{typeLabels[d.type]}</td><td>{d.options?.length?d.options.join(', '):'—'}</td></tr>)}</tbody></table></div>:!adding&&<div className="empty"><ListChecks size={25}/><b>No custom fields yet</b><span>Add a field to collect more context at intake.</span></div>}</section></div>}</>;
}
