import {useState,type FormEvent} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowUpRight,Copy,Plus,RefreshCw,ShieldCheck,Trash2,Users,X} from 'lucide-react';
import {omni} from '../../queries/omni';
import {ErrorBanner,initials,roleNames,type Role,type Environment} from './common';

const roleDefaults={agent:'prod',developer:'dev',tester:'qa'};
const defaultLabels={agent:'Prod',developer:'Dev',tester:'QA'};
type Member={id:string;name:string;username:string;email:string|null;status:'pending'|'active'|'inactive';role:Role;environmentAccess:string[]|null};
type Invite={email:string;token:string};
type Mode='create'|'grant'|Member;
export function Team({workspace,name,options}:{workspace:string;name:string;options:{id:string;name:string}[]}){
 const rosterConfig=omni.roster({input:{workspace}}),roster=useQuery({...rosterConfig,refetchInterval:q=>q.state.data?.some(m=>m.status==='pending')?10000:false}),env=useQuery(omni.environments({input:{workspace}}));const qc=useQueryClient();
 const [mode,setMode]=useState<Mode|null>(null),[notice,setNotice]=useState('');
 const [invite,setInvite]=useState<Invite|null>(null);
 const [deleteTarget,setDeleteTarget]=useState<Member|null>(null);
 const renew=useMutation(omni.renewInvitation);
 async function renewLink(userId:string){
  setNotice('');try{const result=await renew.mutateAsync({workspace,userId});setInvite({email:result.email,token:result.verificationToken});}catch{/* shown inline */}
 }
 async function invited(result:Invite){setInvite(result);await complete('Invitation created. Account is pending verification.');}
 function open(value:Mode|null){setNotice('');setMode(value);}
 async function complete(message:string){setMode(null);await qc.invalidateQueries({queryKey:rosterConfig.queryKey});setNotice(message);}
 async function removed(user:Member){
  qc.setQueryData(rosterConfig.queryKey,current=>current?.filter(member=>member.id!==user.id));
  setDeleteTarget(null);setNotice(`${user.name} was removed from ${name}.`);
  await Promise.all([qc.invalidateQueries({queryKey:rosterConfig.queryKey}),qc.invalidateQueries({queryKey:omni.assigneesKey})]);
 }
 const showKey=(key:string)=>{const d=env.data?.find(e=>e.key===key);return d?`${d.name}${d.enabled?'':' (disabled)'}`:key;};
 return <><div className="heading"><div><div className="eyebrow">ADMINISTRATION</div><h1>Role Management</h1><p>Invite staff and manage their roles and environment access in {name}.</p></div><button className="primary" onClick={()=>open('create')}><Plus size={15}/> Invite staff</button></div>
 <div className="team-summary"><div className="team-icon"><ShieldCheck size={22}/></div><div><strong>Default environment access</strong><p>Agent → Prod · Developer → Dev · Tester → QA. Override these defaults for an individual workspace member.</p></div></div>
 {notice&&<p role="status" className="notice">{notice}</p>}<ErrorBanner error={roster.error||env.error||renew.error}/>
 <section className="panel env-settings"><div className="panel-title"><h2>Team members</h2><div className="actions"><button className="secondary icon" aria-label="Refresh roster" title="Refresh roster" disabled={roster.isFetching} onClick={()=>void roster.refetch()}><RefreshCw size={14}/></button>{options.length>1&&<button className="secondary" disabled={!roster.data?.some(x=>x.role!=='admin'&&x.status!=='inactive')} onClick={()=>open('grant')}><Users size={14}/> Grant workspace access</button>}</div></div>
 {roster.isPending?<div className="empty" role="status">Loading team…</div>:<div className="table-scroll"><table><thead><tr><th>Name</th><th>Email or username</th><th>Role</th><th>Status</th><th>Environment access</th><th>Actions</th></tr></thead><tbody>{roster.data?.map(user=><tr key={user.id}><td><span className="person"><span className="avatar">{initials(user.name)}</span><b>{user.name}</b></span></td><td>{user.email??user.username}</td><td><span className={`pill ${user.role==='admin'?'open':'resolved'}`}>{roleNames[user.role]}</span></td><td><span className={`pill ${user.status==='inactive'?'closed':user.status==='pending'?'in_progress':'resolved'}`}>{user.status==='inactive'?'Inactive':user.status==='pending'?'Pending':'Active'}</span></td><td>{user.role==='admin'?'All environments':user.environmentAccess===null?`${showKey(roleDefaults[user.role])} · Default`:user.environmentAccess.map(showKey).join(', ')||'No access'}</td><td><div className="actions">{user.status==='pending'&&<button className="secondary" aria-label={`New verification link for ${user.name}`} disabled={renew.isPending} onClick={()=>void renewLink(user.id)}>New link</button>}{user.role!=='admin'&&user.status!=='inactive'&&<button className="secondary" aria-label={`Edit access for ${user.name}`} onClick={()=>open(user)} disabled={!env.data}>Edit access</button>}{user.role!=='admin'&&<button className="secondary team-delete" aria-label={`Delete ${user.name}`} onClick={()=>{setNotice('');setDeleteTarget(user);}}><Trash2 size={14}/> Delete</button>}</div></td></tr>)}</tbody></table></div>}</section>
 {mode&&<TeamEditor workspace={workspace} mode={mode} options={options} members={roster.data??[]} environments={env.data??[]} close={()=>open(null)} complete={complete} invited={invited}/>}
 {invite&&<PreviewInvitation invite={invite} close={()=>setInvite(null)}/>}
 {deleteTarget&&<DeleteStaff workspace={workspace} workspaceName={name} member={deleteTarget} close={()=>setDeleteTarget(null)} removed={()=>removed(deleteTarget)}/>}
 </>;
}
function DeleteStaff({workspace,workspaceName,member,close,removed}:{workspace:string;workspaceName:string;member:Member;close:()=>void;removed:()=>Promise<void>}){
 const remove=useMutation(omni.removeStaff);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(remove.isPending)return;
  try{await remove.mutateAsync({workspace,userId:member.id});await removed();}catch{/* shown inline */}
 }
 return <dialog className="drawer" aria-labelledby="delete-staff-title" aria-describedby="delete-staff-copy" onCancel={event=>{event.preventDefault();if(!remove.isPending)close();}} ref={d=>{if(d&&!d.open)d.showModal();}}>
  <header><h2 id="delete-staff-title">Delete staff member?</h2></header>
  <form className="drawer-body form-stack" onSubmit={submit}>
   <p id="delete-staff-copy"><strong>{member.name}</strong> will lose access to <strong>{workspaceName}</strong> and be removed from its team list. Ticket history and access to other workspaces will stay intact.</p>
   <ErrorBanner error={remove.error}/>
   <div className="actions"><button type="button" className="secondary" autoFocus onClick={close} disabled={remove.isPending}>Cancel</button><button type="submit" className="primary team-delete-confirm" disabled={remove.isPending}>{remove.isPending?'Deleting…':'Delete user'}</button></div>
  </form>
 </dialog>;
}
function TeamEditor({workspace,mode,options,members,environments,close,complete,invited}:{workspace:string;mode:Mode;options:{id:string;name:string}[];members:Member[];environments:Environment[];close:()=>void;complete:(message:string)=>Promise<void>;invited:(invite:Invite)=>Promise<void>}){
 const create=useMutation(omni.createAgent),grant=useMutation(omni.grantAgent),setAccess=useMutation(omni.setEnvironmentAccess);
 const member=typeof mode==='object'?mode:null;
 const [role,setRole]=useState<Exclude<Role,'admin'>>('agent'),[useDefault,setUseDefault]=useState(member?.environmentAccess==null);
 const [keys,setKeys]=useState<string[]>(member?.environmentAccess??(member&&member.role!=='admin'?[roleDefaults[member.role]]:[]));
 const heading=mode==='create'?'Invite staff member':mode==='grant'?'Grant workspace access':`Edit access for ${member?.name}`;
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=new FormData(event.currentTarget);
  try{
   if(mode==='create'){const email=String(form.get('email')).trim().toLowerCase();const result=await create.mutateAsync({workspace,role,name:String(form.get('name')),email});await invited({email,token:result.verificationToken});}
   else if(mode==='grant'){await grant.mutateAsync({workspace:String(form.get('target')),agentId:String(form.get('agent'))});await complete('Workspace access granted.');}
   else if(member){await setAccess.mutateAsync({workspace,userId:member.id,keys:useDefault?null:keys});await complete('Environment access saved.');}
  }catch{/* displayed inline */}
 }
 return <dialog className="drawer" ref={d=>{if(d&&!d.open)d.showModal();}} onCancel={close} aria-labelledby="team-dialog"><header><h2 id="team-dialog">{heading}</h2><button className="secondary icon" aria-label="Close" onClick={close}><X size={18}/></button></header><form className="drawer-body form-stack" onSubmit={submit}><ErrorBanner error={create.error||grant.error||setAccess.error}/>
 {mode==='create'?<><label>Full name<input name="name" required maxLength={100}/></label><label>Email<input name="email" type="email" required maxLength={254}/></label><label>Role<select aria-label="Role" value={role} onChange={e=>setRole(e.target.value as typeof role)}>{(['agent','developer','tester'] as const).map(r=><option value={r} key={r}>{roleNames[r]}</option>)}</select><small>Default environment: {defaultLabels[role]}.</small></label><small>The account stays Pending until the recipient verifies the link and sets a password.</small></>:mode==='grant'?<><label>Team member<select name="agent" required>{members.filter(x=>x.role!=='admin'&&x.status!=='inactive').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Grant access to<select name="target" required>{options.filter(x=>x.id!==workspace).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><small>The role default applies in the new workspace unless you override it there.</small></label></>:<><label className="check-label"><input type="checkbox" checked={useDefault} onChange={e=>setUseDefault(e.target.checked)}/> Use role default ({member?.role&&member.role!=='admin'?defaultLabels[member.role]:''})</label><fieldset className="form-stack ticket-extra" disabled={useDefault}><legend>Allowed environments</legend>{environments.map(env=><label className="check-label" key={env.key}><input type="checkbox" checked={keys.includes(env.key)} onChange={e=>setKeys(current=>e.target.checked?[...current,env.key]:current.filter(k=>k!==env.key))}/>{env.name}{!env.enabled?' (disabled)':''}</label>)}</fieldset><small>No selected environments means no ticket access in this workspace. Disabled environments are unavailable until re-enabled.</small></>}
 <div><button className="primary" disabled={create.isPending||grant.isPending||setAccess.isPending}>{mode==='create'?(create.isPending?'Creating…':'Create invitation'):mode==='grant'?'Grant access':'Save access'}</button></div></form></dialog>;
}

function PreviewInvitation({invite,close}:{invite:Invite;close:()=>void}){
 const [copied,setCopied]=useState(false);
 const link=`${window.location.origin}/verify-account#${invite.token}`;
 return <dialog className="drawer" ref={d=>{if(d&&!d.open)d.showModal();}} onCancel={close} aria-labelledby="preview-invite">
  <header><div className="drawer-heading"><span className="eyebrow">PREVIEW ONLY</span><h2 id="preview-invite">Test verification link</h2></div><button className="secondary icon" aria-label="Close verification link" onClick={close}><X size={18}/></button></header>
  <div className="drawer-body form-stack"><p>For <strong>{invite.email}</strong>. No email was sent. Open the link to test what the recipient would see.</p>
   <label>Verification link<input readOnly value={link} onFocus={e=>e.currentTarget.select()}/></label>
   <small>The link expires in 24 hours and can only be used once. Generating a new link invalidates the old one.</small>
   <div className="actions"><a className="primary" href={link} target="_blank" rel="noopener noreferrer">Open test link <ArrowUpRight size={14}/></a><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true);}catch{setCopied(false);}}}><Copy size={14}/> {copied?'Copied':'Copy link'}</button></div>
  </div>
 </dialog>;
}
