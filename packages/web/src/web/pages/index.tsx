import { useEffect,useState,type FormEvent,type ReactNode } from 'react';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, Inbox, Layers3, LayoutDashboard, Server, LogOut, ShieldCheck, Gauge, Settings, SlidersHorizontal, Ticket, Users, ContactRound } from 'lucide-react';
import { omni } from '../queries/omni';
import { Brand, ErrorBanner, initials, roleNames, type Role } from '../components/omni/common';
import { Team } from '../components/omni/team';
import { TicketFields } from '../components/omni/ticket-fields';
import { EnvironmentSettings } from '../components/omni/environments';
import {CustomerManagement} from '../components/omni/customers';
import { Queue } from '../components/omni/queue';
import { ServiceManagement } from '../components/omni/service-management';
import { Overview } from '../components/omni/overview';
function SignIn({signedIn}:{signedIn:()=>void}){
 const login=useMutation(omni.login);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);try{const {token}=await login.mutateAsync({username:String(f.get('username')),password:String(f.get('password'))});sessionStorage.setItem('omni-session',token);signedIn();}catch{/* shown inline */}}
 return <main className="login"><aside><Brand/><div className="pitch"><span className="eyebrow">CUSTOMER SUPPORT WORKSPACE</span><h1>Customer escalations, in one queue.</h1><p>Review issues from chat and voice, assign the right owner, and keep the next action clear.</p></div><div className="login-foot"><ShieldCheck size={17}/> Role-based access · Dev, QA, and Prod</div></aside><div className="login-body"><form onSubmit={submit}><div className="login-icon"><Ticket size={25}/></div><h2>Sign in</h2><p>Use your workspace account to access OmniC360.</p><ErrorBanner error={login.error}/><label>Email or username<input name="username" aria-label="Email or username" required maxLength={254} autoComplete="username" placeholder="Enter your email or username"/></label><label>Password<input name="password" type="password" required maxLength={128} autoComplete="current-password" placeholder="Enter your password"/></label><button className="primary" disabled={login.isPending}>{login.isPending?'Signing in…':'Sign in'}<ArrowRight size={16}/></button></form></div></main>;
}
function Console({actor,workspaces,signOut}:{actor:{name:string;role:Role};workspaces:{id:string;name:string}[];signOut:()=>void}){
 const isAdmin=actor.role==='admin';
 const queueLink=new URLSearchParams(window.location.search);
 const linkedWorkspace=queueLink.get('workspace');
 const [view,setView]=useState<'overview'|'tickets'|'fields'|'roles'|'settings'|'service'|'customers'>(isAdmin&&queueLink.get('view')!=='tickets'?'overview':'tickets');
 const [workspace,setWorkspace]=useState(workspaces.find(x=>x.id===linkedWorkspace)?.id??workspaces.find(x=>x.id==='northstar-demo')?.id??workspaces[0]?.id??'');
 const [environment,setEnvironment]=useState(queueLink.get('env')??'prod');
 const [focusedTicket,setFocusedTicket]=useState<number|undefined>();
 const [contactFilter,setContactFilter]=useState<{id:number;name:string}|undefined>();
 const navigate=(next:typeof view)=>{setFocusedTicket(undefined);setContactFilter(undefined);setView(next);};
 const showsEnvironment=view==='overview'||view==='tickets'||view==='service'||view==='customers';
 const environments=useQuery({...omni.environments({input:{workspace}}),enabled:Boolean(workspace)&&showsEnvironment});
 const rows=environments.data??[];
 const active=rows.find(x=>x.key===environment)??rows.find(x=>x.enabled)??rows[0];
 const logout=useMutation(omni.logout);const selected=workspaces.find(x=>x.id===workspace);
 const nav=isAdmin?[
  {key:'overview',label:'Dashboard',icon:LayoutDashboard},
  {key:'customers',label:'Customer Management',icon:ContactRound},
  {key:'tickets',label:'Ticket Management',icon:Inbox},
  {key:'service',label:'Service Management',icon:Gauge},
  {key:'fields',label:'Custom Actions',icon:SlidersHorizontal},
  {key:'roles',label:'Role Management',icon:Users},
  {key:'settings',label:'Settings',icon:Settings},
 ] as const:[{key:'tickets',label:'Escalation queue',icon:Inbox}] as const;
 async function leave(){try{await logout.mutateAsync();signOut();}catch(e){if((e as {status?:number}).status===401)signOut();}}
 return <div className="shell"><aside className="rail"><Brand/><nav className="rail-main" aria-label="Workspace navigation"><div className="rail-label">WORKSPACE</div>{nav.map(({key,label,icon:Icon})=><button key={key} aria-label={label} title={label} aria-pressed={view===key} className={view===key?'rail-active':''} onClick={()=>navigate(key)}><Icon size={17}/><span>{label}</span></button>)}</nav><div className="rail-profile"><div className="avatar">{initials(actor.name)}</div><div className="profile-text"><b>{actor.name}</b><small>{roleNames[actor.role]}</small></div><button className="icon" onClick={()=>void leave()} disabled={logout.isPending} aria-label="Sign out" title="Sign out"><LogOut size={17}/></button></div></aside>
 <div className="workspace"><header className="top"><span className="crumb"><Layers3 size={16}/> Workspace <ChevronRight size={14}/> <b>{nav.find(x=>x.key===view)?.label}</b></span><div className="scope"><label><span>Customer</span><select aria-label="Customer" value={workspace} disabled={!workspaces.length} onChange={e=>{setWorkspace(e.target.value);setEnvironment('prod');setFocusedTicket(undefined);setContactFilter(undefined);}}>{workspaces.length?workspaces.map(x=><option value={x.id} key={x.id}>{x.name}</option>):<option value="">None</option>}</select></label>{showsEnvironment&&<label><span>Environment</span><select aria-label="Environment" className={`environment ${active?.key??''}`} disabled={!active||environments.isError} value={active?.key??''} onChange={e=>{setEnvironment(e.target.value);setFocusedTicket(undefined);}}>{rows.length?rows.map(env=><option key={env.key} value={env.key}>{env.name}{!env.enabled?' (disabled)':''}</option>):<option value="">{environments.isPending&&selected?'Loading…':'None available'}</option>}</select></label>}</div></header>
 <main className="main"><ErrorBanner error={logout.error}/>{selected?view==='settings'?<EnvironmentSettings key={workspace} workspace={workspace} name={selected.name}/>:view==='roles'?<Team key={workspace} workspace={workspace} name={selected.name} options={workspaces}/>:view==='fields'?<TicketFields key={workspace} workspace={workspace} name={selected.name}/>:<><div className="heading"><div><div className="eyebrow">{isAdmin?'ADMIN CONSOLE':'OPERATOR CONSOLE'} / {selected.name}</div><h1>{view==='overview'?'Admin dashboard':view==='service'?'Service Management':view==='customers'?'Customer Management':isAdmin?'Ticket Management':'Escalation queue'}</h1><p>{view==='overview'?'See how many tickets are in each state for the selected environment.':view==='service'?'Manage service policies and review performance for the selected environment.':view==='customers'?'Manage customer contacts and see which tickets are linked to them.':'Find, review, and manage tickets in the selected environment.'}</p></div></div>
 {environments.isPending?<div className="empty panel" role="status">Loading environments…</div>:environments.isError?<><ErrorBanner error={environments.error}/><button className="secondary" onClick={()=>void environments.refetch()}>Retry</button></>:active?view==='overview'?<Overview scope={{workspace,env:active.key}} environment={active} manage={()=>navigate('tickets')}/>:view==='service'?<ServiceManagement key={`${workspace}/${active.key}`} scope={{workspace,env:active.key}} environment={active.name} readOnly={!active.enabled} openTicket={id=>{setFocusedTicket(id);setView('tickets');}}/>:view==='customers'?<CustomerManagement key={`${workspace}/${active.key}`} scope={{workspace,env:active.key}} environment={active.name} showTickets={contact=>{setContactFilter(contact);setView('tickets');}}/>:<Queue key={`${workspace}/${active.key}`} scope={{workspace,env:active.key}} name={selected.name} environment={active.name} readOnly={!active.enabled} initialTicket={focusedTicket} contactFilter={contactFilter} clearContact={()=>setContactFilter(undefined)}/>:<div className="empty panel"><Server size={25}/><b>No environments available</b><span>Ask your administrator to grant access to an enabled environment.</span></div>}</>:<div className="empty panel"><Inbox size={28}/><b>No customer workspaces assigned</b><span>Ask your administrator to grant workspace access.</span></div>}</main></div></div>;
}
type WorkspaceSession={actor:{name:string;role:Role};workspaces:{id:string;name:string}[];signOut:()=>void};
export default function Index(){
 return <WorkspaceAccess>{session=><Console {...session}/>}</WorkspaceAccess>;
}
export function WorkspaceAccess({children}:{children:(session:WorkspaceSession)=>ReactNode}){
 const qc=useQueryClient();const [signed,setSigned]=useState(()=>Boolean(sessionStorage.getItem('omni-session')));
 const me=useQuery({...omni.me(),enabled:signed,retry:false,staleTime:30000});
 const clear=()=>{sessionStorage.removeItem('omni-session');setSigned(false);qc.clear();};
 useEffect(()=>{if((me.error as {status?:number}|null)?.status===401){sessionStorage.removeItem('omni-session');setSigned(false);qc.clear();}},[me.error,qc]);
 if(!signed)return <SignIn signedIn={()=>{qc.clear();setSigned(true);}}/>;
 if(me.isPending)return <main className="full empty" role="status">Loading OmniC360…</main>;
 if(!me.data)return <main className="full empty"><ErrorBanner error={me.error}/><div className="actions"><button className="secondary" onClick={()=>void me.refetch()}>Retry</button><button className="secondary" onClick={clear}>Back to sign in</button></div></main>;
 return children({actor:me.data.actor,workspaces:me.data.workspaces,signOut:clear});
}
