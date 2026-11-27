import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useParams } from 'wouter';
import { ErrorBanner, type Scope } from '../components/omni/common';
import { Detail } from '../components/omni/queue';
import { omni } from '../queries/omni';
import { WorkspaceAccess } from './index';

function TicketFrame({scope,name,environment,children}:{scope?:Scope;name?:string;environment?:string;children:React.ReactNode}){
 const query=new URLSearchParams({view:'tickets',...(scope??{})});
 return <main className="ticket-page"><nav className="ticket-page-top" aria-label="Ticket navigation">
  <a className="secondary" href={`/?${query}`}><ArrowLeft size={15}/> Ticket queue</a>
  {name&&<span className="context">{name}{environment?` / ${environment}`:''}</span>}
 </nav>{children}</main>;
}
function Unavailable(){return <div className="empty panel"><b>Ticket not available</b><span>Check the link and your access to this workspace and environment.</span></div>;}
function ScopedTicket({scope,id,name}:{scope:Scope;id:number;name:string}){
 const environments=useQuery(omni.environments({input:{workspace:scope.workspace}}));
 const environment=environments.data?.find(item=>item.key===scope.env);
 return <TicketFrame scope={scope} name={name} environment={environment?.name}>
  {environments.isPending?<div className="empty panel" role="status">Loading environment…</div>:environments.isError?<div className="empty panel"><ErrorBanner error={environments.error}/><button className="secondary" onClick={()=>void environments.refetch()}>Retry</button></div>:environment?<>
   {!environment.enabled&&<p className="notice">This environment is disabled. Ticket details are read-only.</p>}
   <Detail key={`${scope.workspace}/${scope.env}/${id}`} scope={scope} id={id} readOnly={!environment.enabled}/>
  </>:<Unavailable/>}
 </TicketFrame>;
}
export default function TicketPage(){
 const params=useParams<{workspace:string;env:string;id:string}>();
 let workspace='';
 try{workspace=decodeURIComponent(params.workspace);}catch{/* malformed link */}
 const env=params.env,id=Number(params.id);
 const valid=workspace.length>0&&workspace.length<=100&&/^[a-z][a-z0-9-]{0,31}$/.test(env)&&/^[1-9]\d*$/.test(params.id)&&Number.isSafeInteger(id)&&id>=1000;
 return <WorkspaceAccess>{({workspaces})=>{
  const member=valid&&workspaces.find(item=>item.id===workspace);
  return member?<ScopedTicket scope={{workspace,env}} id={id} name={member.name}/>:<TicketFrame><Unavailable/></TicketFrame>;
 }}</WorkspaceAccess>;
}
