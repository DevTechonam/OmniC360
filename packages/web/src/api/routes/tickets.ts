import {and,desc,eq,or,like,count,sql} from 'drizzle-orm';
import {ORPCError} from '@orpc/server';
import {z} from 'zod';
import {findContact,requireContact} from './customers';
import {db} from '../database';
import {contactNumber,publicId,ticketNumber} from '../database/numeric-ids';
import {customerContacts,events,memberships,ticketMilestones,tickets,users} from '../database/schema';
import {authed} from '../middleware/session';
import {customFieldError,customValues} from './ticket-settings';
import {envKey,hasAccess,requireEnvironment} from './environments';
export const status=z.enum(['open','in_progress','resolved','closed']);
export const priority=z.enum(['low','normal','high','urgent']);
const scope=z.object({workspace:z.string().min(1).max(100),env:envKey});
const item=scope.extend({id:ticketNumber});
export const fields=z.object({subject:z.string().trim().min(1).max(160),description:z.string().trim().min(1).max(8000),priority:priority.default('normal'),contact:z.string().trim().max(160).optional()});
const within=(x:z.infer<typeof scope>)=>and(eq(tickets.workspace,x.workspace),eq(tickets.env,x.env));
export async function getTicketNumber(key:string){
  const [row]=await db.select({id:tickets.publicId}).from(tickets).where(eq(tickets.id,key)).limit(1);
  return publicId(row?.id??null);
}
async function find(input:z.infer<typeof item>){
  const [ticket]=await db.select().from(tickets).where(and(within(input),eq(tickets.publicId,input.id))).limit(1);
  if(!ticket) throw new ORPCError('NOT_FOUND',{message:'Ticket not found.'});return ticket;
}
export async function changeTicket(input:z.infer<typeof item>&{status?:z.infer<typeof status>;assigneeId?:string|null;customerContactId?:number},actor:string){
    const prior=await find(input);
    let assigneeName='';
    if(input.assigneeId){
      const [assignee]=await db.select({name:users.name,role:users.role,access:memberships.environmentAccess}).from(users).innerJoin(memberships,eq(users.id,memberships.userId)).where(and(eq(users.id,input.assigneeId),eq(memberships.workspace,input.workspace),eq(users.status,'active'))).limit(1);
      if(!assignee||!hasAccess(assignee.role,assignee.access,input.env)) throw new ORPCError('BAD_REQUEST',{message:'Assignee does not have access to this environment.'});assigneeName=assignee.name;
    }
    const messages=[];
    const customer=input.customerContactId===undefined?undefined:await requireContact(input.workspace,input.customerContactId);
    if(customer&&customer.key!==prior.customerContactId)messages.push(`Linked customer contact: ${customer.name}.`);
    if(input.status!==undefined&&input.status!==prior.status) messages.push(`Changed status to ${input.status.replace('_',' ')}.`);
    if(input.assigneeId!==undefined&&input.assigneeId!==prior.assigneeId) messages.push(assigneeName?`Assigned to ${assigneeName}.`:'Removed assignment.');
    if(messages.length){const now=new Date().toISOString(); await db.batch([
      db.update(tickets).set({status:input.status,assigneeId:input.assigneeId,customerContactId:customer?.key,updatedAt:now}).where(and(within(input),eq(tickets.publicId,input.id))),
      db.insert(events).values({id:crypto.randomUUID(),ticketId:prior.id,actor:actor,body:messages.join(' '),createdAt:now}),
      ...(input.status==='resolved'||input.status==='closed'?[db.insert(ticketMilestones).values({ticketId:prior.id,kind:'resolution' as const,createdAt:now,actor:actor}).onConflictDoNothing()]:[]),
    ]);}return {ok:true};
}
export const queue={
  list:authed.input(scope.extend({q:z.string().max(160).default(''),status:status.optional(),priority:priority.optional(),customerContactId:contactNumber.optional(),offset:z.number().int().min(0).max(1_000_000).default(0)})).handler(async ({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env);
    const term=`%${input.q.trim()}%`;
    const filter=and(within(input),input.customerContactId?eq(customerContacts.publicId,input.customerContactId):undefined,input.status?eq(tickets.status,input.status):undefined,input.priority?eq(tickets.priority,input.priority):undefined,
      input.q.trim()?or(like(tickets.subject,term),like(sql`CAST(${tickets.publicId} AS TEXT)`,term),like(tickets.externalReference,term),like(customerContacts.name,term),like(customerContacts.email,term)):undefined);
    const [rows,[{total}],all]=await Promise.all([
      db.select({id:tickets.publicId,subject:tickets.subject,priority:tickets.priority,status:tickets.status,source:tickets.source,assigneeName:users.name,customerName:customerContacts.name,customerUnverified:customerContacts.unverified,updatedAt:tickets.updatedAt}).from(tickets)
        .leftJoin(users,eq(users.id,tickets.assigneeId)).leftJoin(customerContacts,and(eq(customerContacts.id,tickets.customerContactId),eq(customerContacts.workspace,tickets.workspace))).where(filter).orderBy(desc(tickets.updatedAt),tickets.id).limit(25).offset(input.offset),
      db.select({total:count()}).from(tickets).leftJoin(customerContacts,and(eq(customerContacts.id,tickets.customerContactId),eq(customerContacts.workspace,tickets.workspace))).where(filter),db.select({status:tickets.status}).from(tickets).where(within(input)),
    ]);
    const counts={open:0,in_progress:0,resolved:0,closed:0}; for(const row of all) counts[row.status]++;
    return {items:rows.map(row=>({...row,id:publicId(row.id)})),total,counts};
  }),
  detail:authed.input(item).handler(async({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env); const {retry,payloadHash,id:key,publicId:number,customerContactId,...data}=await find(input);
    const customer=customerContactId?await findContact(input.workspace,customerContactId):null;
    const [milestones,activity]=await Promise.all([
      db.select({kind:ticketMilestones.kind,createdAt:ticketMilestones.createdAt,actor:ticketMilestones.actor}).from(ticketMilestones).where(eq(ticketMilestones.ticketId,key)),
      db.select({id:events.id,actor:events.actor,body:events.body,createdAt:events.createdAt}).from(events).where(eq(events.ticketId,key)).orderBy(desc(events.createdAt),desc(events.id)),
    ]);
    return {...data,id:publicId(number),customerContactId:customer?.id??null,customer,milestones,activity};
  }),
  create:authed.input(scope.merge(fields).extend({customerContactId:contactNumber,customFields:customValues.optional()})).handler(async({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env,true);
    const customer=await requireContact(input.workspace,input.customerContactId);
    const invalid=await customFieldError(input.workspace,input.customFields);
    if(invalid)throw new ORPCError('BAD_REQUEST',{message:invalid});
    const ticket=crypto.randomUUID(),now=new Date().toISOString();
    await db.batch([db.insert(tickets).values({id:ticket,workspace:input.workspace,env:input.env,subject:input.subject,description:input.description,customerContactId:customer.key,contact:input.contact,customFields:input.customFields,priority:input.priority,source:'manual',createdAt:now,updatedAt:now}),
      db.insert(events).values({id:crypto.randomUUID(),ticketId:ticket,actor:context.actor.name,body:'Created this ticket.',createdAt:now})]);return {id:await getTicketNumber(ticket)};
  }),
  assignees:authed.input(scope).handler(async({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env);
    const rows=await db.select({id:users.id,name:users.name,role:users.role,access:memberships.environmentAccess}).from(users)
      .innerJoin(memberships,eq(users.id,memberships.userId)).where(and(eq(memberships.workspace,input.workspace),eq(users.status,'active'))).orderBy(users.name);
    return rows.filter(x=>hasAccess(x.role,x.access,input.env)).map(({id,name})=>({id,name}));
  }),
  update:authed.input(item.extend({status:status.optional(),assigneeId:z.string().uuid().nullable().optional(),customerContactId:contactNumber.optional()}).refine(x=>x.status!==undefined||x.assigneeId!==undefined||x.customerContactId!==undefined)).handler(async({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env,true);return changeTicket(input,context.actor.name);
  }),
  respond:authed.input(item).handler(async({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env,true);const ticket=await find(input);
    if(ticket.status==='resolved'||ticket.status==='closed')throw new ORPCError('BAD_REQUEST',{message:'Record the first response before resolving or closing the ticket.'});
    const now=new Date().toISOString();
    await db.insert(ticketMilestones).values({ticketId:ticket.id,kind:'response',createdAt:now,actor:context.actor.name}).onConflictDoNothing();
    return {ok:true};
  }),
  note:authed.input(item.extend({body:z.string().trim().min(1).max(4000)})).handler(async({context,input})=>{
    await requireEnvironment(context.actor,input.workspace,input.env,true);const ticket=await find(input);const now=new Date().toISOString();
    await db.batch([db.insert(events).values({id:crypto.randomUUID(),ticketId:ticket.id,actor:context.actor.name,body:input.body,createdAt:now}),
      db.update(tickets).set({updatedAt:now}).where(and(within(input),eq(tickets.publicId,input.id)))]);return {ok:true};
  }),
};
