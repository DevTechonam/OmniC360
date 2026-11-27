import {useState,type FormEvent} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {Plus,Server,X} from 'lucide-react';
import {omni} from '../../queries/omni';
import {ErrorBanner,type Environment} from './common';
export function EnvironmentSettings({workspace,name}:{workspace:string;name:string}){
 const config=omni.environments({input:{workspace}}),rows=useQuery(config),qc=useQueryClient();
 const [edit,setEdit]=useState<Environment|'new'|null>(null),[notice,setNotice]=useState('');
 return <><div className="heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Settings</h1><p>Create and manage ticket environments for {name}.</p></div><button className="primary" onClick={()=>{setNotice('');setEdit('new');}} disabled={!rows.data||rows.data.length>=30}><Plus size={16}/> New environment</button></div>
 <div className="team-summary"><div className="team-icon"><Server size={21}/></div><div><strong>Stable environment keys</strong><p>Renaming changes the display name, not the API key. Disabled environments remain available to admins for historical review.</p></div></div>
 {notice&&<p className="notice" role="status">{notice}</p>}<ErrorBanner error={rows.error}/>
 <section className="panel env-settings"><div className="panel-title"><h2>Workspace environments</h2><span className="context">{rows.data?.length??'—'} configured</span></div>{rows.isPending&&<div className="empty" role="status">Loading environments…</div>}{rows.data&&<div className="table-scroll"><table><thead><tr><th>Name</th><th>Environment key</th><th>Status</th><th aria-label="Actions"/></tr></thead><tbody>{rows.data.map(env=><tr key={env.key}><td><b>{env.name}</b></td><td><code>{env.key}</code></td><td><span className={`pill ${env.enabled?'resolved':''}`}>{env.enabled?'Enabled':'Disabled'}</span></td><td><button className="secondary" aria-label={`Edit ${env.name}`} onClick={()=>{setNotice('');setEdit(env);}}>Edit</button></td></tr>)}</tbody></table></div>}</section>
 {edit&&<EnvironmentEditor workspace={workspace} value={edit==='new'?undefined:edit} close={()=>setEdit(null)} saved={async()=>{setEdit(null);await qc.invalidateQueries({queryKey:config.queryKey});setNotice(edit==='new'?'Environment created.':'Environment updated.');}}/>}</>;
}
function EnvironmentEditor({workspace,value,close,saved}:{workspace:string;value?:Environment;close:()=>void;saved:()=>Promise<void>}){
 const save=useMutation(omni.saveEnvironment);
 const [name,setName]=useState(value?.name??''),[key,setKey]=useState<string|null>(value?.key??null);
 const suggested=name.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^[^a-z]+|-+$/g,'').slice(0,32);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);try{await save.mutateAsync({workspace,name,key:key??suggested,enabled:f.has('enabled'),create:!value});await saved();}catch{/* shown inline */}}
 return <dialog className="drawer" ref={d=>{if(d&&!d.open)d.showModal();}} onCancel={close} aria-labelledby="env-editor"><header><h2 id="env-editor">{value?'Edit environment':'New environment'}</h2><button className="secondary icon" aria-label="Close" onClick={close}><X size={18}/></button></header><form className="drawer-body form-stack" onSubmit={submit}><ErrorBanner error={save.error}/><label>Display name<input required maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g., Staging"/></label><label>Environment key<input required pattern="[a-z][a-z0-9\-]{0,31}" maxLength={32} value={key??suggested} readOnly={!!value} onChange={e=>setKey(e.target.value)}/><small>This key cannot be changed once created.</small></label><label className="check-label"><input type="checkbox" name="enabled" defaultChecked={value?.enabled??true}/> Enabled</label><p>Disabling blocks new tickets and edits without deleting existing tickets.</p><div><button className="primary" disabled={save.isPending}>{value?'Save environment':'Create environment'}</button></div></form></dialog>;
}
