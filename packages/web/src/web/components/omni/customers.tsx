import {useState,type FormEvent} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowLeft,ArrowRight,ChevronDown,Eye,Pencil,Plus,Search,Trash2,X} from 'lucide-react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import {customers} from '../../queries/customers';
import {omni} from '../../queries/omni';
import {ErrorBanner,type Scope} from './common';

export type Contact={id:number;name:string;email:string|null;unverified:boolean};
type ContactProfile=Contact & {firstName:string|null;lastName:string|null;primaryPhone:string|null;secondaryEmail:string|null;secondaryPhone:string|null;notificationPreference:'sms'|'email'|null};
export function CustomerPicker({scope,value,current,onChange,disabled=false,required=false}:{scope:Scope;value?:number;current?:Contact|null;onChange:(id:number|undefined)=>void;disabled?:boolean;required?:boolean}){
 const [search,setSearch]=useState('');
 const lookup=useQuery(customers.choices({input:{...scope,q:search}}));
 const options=lookup.data?.items??[];
 const pinned=current?.id===value&&!options.some(x=>x.id===value)?current:null;
 return <div className="customer-picker">
  <ErrorBanner error={lookup.error}/>
  <label>Find a contact<input maxLength={160} placeholder="Search contacts by name or email" disabled={disabled} value={search} onChange={e=>onSearch(e.target.value)}/></label>
  <label>Customer contact<select aria-label="Customer contact" name="customerContactId" disabled={disabled||lookup.isPending||lookup.isError} required={required} value={value??''} onChange={e=>{if(e.target.value)onChange(Number(e.target.value));}}>
   <option value="" disabled>{lookup.isPending?'Loading contacts…':lookup.isError?'Contacts unavailable':options.length?'Select a contact':'No matching contacts'}</option>
   {pinned&&<option value={pinned.id} disabled={pinned.unverified}>{pinned.name}</option>}
   {options.map(c=><option key={c.id} value={c.id}>{c.name}{c.email?` · ${c.email}`:''}</option>)}
  </select></label>
  {lookup.data?.hasMore&&<p className="field-subtitle">Showing the first 30 matches. Search to narrow the list.</p>}
  {required&&!search&&!lookup.isPending&&!options.length&&!lookup.isError&&<p className="field-subtitle">An admin must add a contact before you can create a ticket.</p>}
 </div>;
 function onSearch(value:string){if(required)onChange(undefined);setSearch(value);}
}
export function CustomerManagement({scope,environment,showTickets}:{scope:Scope;environment:string;showTickets:(contact:{id:number;name:string})=>void}){
 const [q,setQ]=useState(''),[offset,setOffset]=useState(0),[notice,setNotice]=useState('');
 const [dialog,setDialog]=useState<{action:'view'|'edit'|'delete';contact:ContactProfile}|'new'|null>(null);
 const directory=useQuery(customers.list({input:{...scope,q,offset}}));
 function deleted(contact:ContactProfile){
  if(offset&&directory.data&&directory.data.total<=offset+1)setOffset(offset-25);
  setDialog(null);setNotice(`${contact.name} was deleted.`);
 }
 return <section className="panel" aria-label="Customer contact directory">
  <div className="panel-title customer-toolbar"><div><h2>Contact directory</h2><p className="field-subtitle">Contacts are shared across this customer’s environments. Ticket counts are for {environment}.</p></div><button className="primary" onClick={()=>{setNotice('');setDialog('new');}}><Plus size={16}/> Add contact</button></div>
  <div className="filters"><label className="search"><Search size={16}/><input aria-label="Search contacts" placeholder="Search by contact ID, name, or email" maxLength={160} value={q} onChange={e=>{setQ(e.target.value);setOffset(0);}}/></label></div>
  {notice&&<div className="panel-error"><p role="status" className="notice">{notice}</p></div>}
  {directory.isPending?<div className="empty" role="status">Loading contacts…</div>:directory.isError?<div className="panel-error"><ErrorBanner error={directory.error}/><button className="secondary" onClick={()=>void directory.refetch()}>Retry</button></div>:directory.data.rows.length?<div className="table-scroll"><table className="customer-table"><thead><tr><th scope="col">Contact ID</th><th>Customer contact</th><th>Primary email</th><th>Primary phone</th><th>Notifications</th><th>Tickets in {environment}</th><th>Actions</th></tr></thead><tbody>{directory.data.rows.map(contact=><tr key={contact.id}>
   <td className="number-cell"><span className="ticket-id">{contact.id}</span></td><td><strong>{contact.name}</strong>{contact.unverified&&<small className="field-subtitle">Used when an integration cannot identify the contact.</small>}</td><td>{contact.email??'—'}</td><td>{contact.primaryPhone??'—'}</td><td>{contact.notificationPreference==='sms'?'SMS':contact.notificationPreference==='email'?'Email':'—'}</td>
   <td><button className="ticket-link" aria-label={`View tickets for ${contact.name}`} onClick={()=>showTickets(contact)}>{contact.ticketCount} {contact.ticketCount===1?'ticket':'tickets'} <ArrowRight size={13} aria-hidden="true"/></button></td>
   <td><ContactActions contact={contact} select={action=>{setNotice('');setDialog({action,contact});}}/></td>
  </tr>)}</tbody></table></div>:<div className="empty"><b>{q?'No matching contacts':'No contacts yet'}</b><span>{q?'Try a different contact ID, name, or email.':'Add a contact so staff can link tickets to them.'}</span></div>}
  <footer className="table-foot"><span>{directory.data?.total??'—'} contacts</span><div><button className="icon secondary" disabled={!offset} aria-label="Previous contacts" onClick={()=>setOffset(x=>x-25)}><ArrowLeft size={15}/></button><button className="icon secondary" disabled={!directory.data||offset+25>=directory.data.total} aria-label="Next contacts" onClick={()=>setOffset(x=>x+25)}><ArrowRight size={15}/></button></div></footer>
  {dialog==='new'&&<ContactEditor workspace={scope.workspace} contact={null} close={()=>setDialog(null)}/>}
  {dialog&&dialog!=='new'&&(dialog.action==='view'?<ContactView contact={dialog.contact} close={()=>setDialog(null)}/>:dialog.action==='edit'?<ContactEditor workspace={scope.workspace} contact={dialog.contact} close={()=>setDialog(null)}/>:<ContactDelete workspace={scope.workspace} contact={dialog.contact} close={()=>setDialog(null)} deleted={()=>deleted(dialog.contact)}/>)}
 </section>;
}
function ContactActions({contact,select}:{contact:Contact;select:(action:'view'|'edit'|'delete')=>void}){
 return <Dropdown.Root>
  <Dropdown.Trigger asChild><button type="button" className="secondary" aria-label={`Actions for ${contact.name}`}>Actions <ChevronDown size={14}/></button></Dropdown.Trigger>
  <Dropdown.Portal><Dropdown.Content className="contact-menu" align="end" sideOffset={5} collisionPadding={10}>
   <Dropdown.Item className="contact-menu-item" onSelect={()=>select('view')}><Eye size={15}/> View</Dropdown.Item>
   <Dropdown.Item className="contact-menu-item" disabled={contact.unverified} onSelect={()=>select('edit')}><Pencil size={15}/> Edit</Dropdown.Item>
   <Dropdown.Separator className="contact-menu-divider"/>
   <Dropdown.Item className="contact-menu-item contact-menu-delete" disabled={contact.unverified} onSelect={()=>select('delete')}><Trash2 size={15}/> Delete</Dropdown.Item>
  </Dropdown.Content></Dropdown.Portal>
 </Dropdown.Root>;
}
function ContactView({contact,close}:{contact:ContactProfile;close:()=>void}){
 const fields=[['Primary email',contact.email],['Primary phone',contact.primaryPhone],['Secondary email',contact.secondaryEmail],['Secondary phone',contact.secondaryPhone],['Notification preference',contact.notificationPreference==='sms'?'SMS':contact.notificationPreference==='email'?'Email':null]];
 return <dialog className="drawer" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={close} aria-labelledby="view-contact-title">
  <header><div className="drawer-heading"><span className="eyebrow">CONTACT DETAILS</span><h2 id="view-contact-title">{contact.name}</h2></div><button type="button" className="secondary icon" aria-label="Close contact details" onClick={close}><X size={17}/></button></header>
  <div className="drawer-body form-stack"><dl className="contact-profile"><div><dt>Contact ID</dt><dd><code>{contact.id}</code></dd></div>{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value??'Not set'}</dd></div>)}</dl>
  {contact.unverified&&<p className="field-subtitle">This system contact is used when an integration cannot identify the customer. It cannot be edited or deleted.</p>}</div>
 </dialog>;
}
function ContactDelete({workspace,contact,close,deleted}:{workspace:string;contact:Contact;close:()=>void;deleted:()=>void}){
 const remove=useMutation(customers.remove),qc=useQueryClient();
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(remove.isPending)return;
  try{
   await remove.mutateAsync({workspace,id:contact.id});
   deleted();
   await Promise.all([qc.invalidateQueries({queryKey:customers.key}),qc.invalidateQueries({queryKey:omni.queueKey})]);
  }catch{/* shown inline */}
 }
 return <dialog className="drawer" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={e=>{e.preventDefault();if(!remove.isPending)close();}} aria-labelledby="delete-contact-title" aria-describedby="delete-contact-copy">
  <header><h2 id="delete-contact-title">Delete contact?</h2></header>
  <form className="drawer-body form-stack" onSubmit={submit}>
   <p id="delete-contact-copy"><strong>{contact.name}</strong> will be permanently removed from this workspace and all its environments. Linked tickets will be kept and marked <strong>Unlinked</strong>.</p>
   <ErrorBanner error={remove.error}/>
   <div className="actions"><button type="button" className="secondary" autoFocus onClick={close} disabled={remove.isPending}>Cancel</button><button type="submit" className="primary team-delete-confirm" disabled={remove.isPending}>{remove.isPending?'Deleting…':'Delete contact'}</button></div>
  </form>
 </dialog>;
}
function ContactEditor({workspace,contact,close}:{workspace:string;contact:ContactProfile|null;close:()=>void}){
 const save=useMutation(customers.save),qc=useQueryClient();
 const [preference,setPreference]=useState<'email'|'sms'>(contact?.notificationPreference??'email');
 const [legacyFirst,...legacyLast]=(contact?.name??'').trim().split(/\s+/);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const data=new FormData(e.currentTarget);
  const get=(key:string)=>String(data.get(key)??'').trim();
  try{
   await save.mutateAsync({workspace,id:contact?.id,firstName:get('firstName'),lastName:get('lastName'),primaryEmail:get('primaryEmail')||undefined,primaryPhone:get('primaryPhone')||undefined,secondaryEmail:get('secondaryEmail')||undefined,secondaryPhone:get('secondaryPhone')||undefined,notificationPreference:preference});
   await Promise.all([qc.invalidateQueries({queryKey:customers.key}),qc.invalidateQueries({queryKey:omni.queueKey})]);close();
  }catch{/* shown inline */}
 }
 return <dialog className="drawer" ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={close} aria-labelledby="contact-title">
  <header><div className="drawer-heading"><span className="eyebrow">CUSTOMER MANAGEMENT</span><h2 id="contact-title">{contact?'Edit contact':'Add contact'}</h2></div><button className="secondary icon" aria-label="Close contact" onClick={close}><X size={17}/></button></header>
  <div className="drawer-body"><form className="form-stack" onSubmit={submit}>
   <p className="field-subtitle">Contact records don’t grant sign-in or ticket creation access.</p>
   {contact&&<p className="field-subtitle">Integration contact ID <code className="customer-id">{contact.id}</code></p>}
   <ErrorBanner error={save.error}/>
   <div className="field-grid"><label>First name<input name="firstName" required maxLength={80} defaultValue={contact?.firstName??legacyFirst}/></label><label>Last name<input name="lastName" required maxLength={80} defaultValue={contact?.lastName??legacyLast.join(' ')}/></label></div>
   <label>Primary email{preference==='sms'?' (optional)':''}<input name="primaryEmail" type="email" required={preference==='email'} maxLength={160} defaultValue={contact?.email??''}/></label>
   <label>Primary phone number{preference==='email'?' (optional)':''}<input name="primaryPhone" type="tel" required={preference==='sms'} maxLength={32} defaultValue={contact?.primaryPhone??''}/></label>
   <label>Secondary email (optional)<input name="secondaryEmail" type="email" maxLength={160} defaultValue={contact?.secondaryEmail??''}/></label>
   <label>Secondary phone (optional)<input name="secondaryPhone" type="tel" maxLength={32} defaultValue={contact?.secondaryPhone??''}/></label>
   <label>Notification preference<select value={preference} aria-describedby="contact-preference-note" onChange={e=>setPreference(e.target.value==='sms'?'sms':'email')}><option value="email">Email</option><option value="sms">SMS</option></select></label>
   <p className="field-subtitle" id="contact-preference-note">{preference==='sms'?'SMS requires a primary phone number.':'Email requires a primary email address.'} Saving this preference does not send a notification.</p>
   <div><button className="primary" disabled={save.isPending}>{save.isPending?'Saving…':'Save contact'}</button></div>
  </form></div>
 </dialog>;
}
