import { and,desc,eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { db } from '../database';
import { contactNumber,publicId,ticketNumber } from '../database/numeric-ids';
import { customerContacts,events,tickets } from '../database/schema';
import { clientEnvironment,environmentParams,pagination,permission } from '../middleware/client-access';
import { digest } from '../middleware/session';
import { requireContact } from './customers';
import { customFieldError,customValues } from './ticket-settings';
import { changeTicket,fields,getTicketNumber,priority,status } from './tickets';

const path='/environments/{environment}/tickets' as const;
const ticketPath=environmentParams.extend({ticketId:z.coerce.number().int().min(ticketNumber.minValue).max(ticketNumber.maxValue)});
const summary=z.object({id:ticketNumber,environment:environmentParams.shape.environment,subject:z.string(),priority,status,source:z.enum(['manual','chatbot','ivr']),assigneeId:z.string().nullable(),createdAt:z.iso.datetime(),updatedAt:z.iso.datetime()});
const detail=summary.extend({description:z.string(),externalReference:z.string().nullable(),customerContactId:contactNumber.nullable(),customFields:customValues.nullable()});
const chat=z.object({conversationId:z.string(),messages:z.array(z.object({sender:z.enum(['customer','bot','agent']),sentAt:z.iso.datetime({offset:true}),text:z.string()}))});
const receipt=z.object({id:ticketNumber,environment:environmentParams.shape.environment,createdAt:z.iso.datetime(),replayed:z.boolean()});
const createBody=fields.extend({customerContactId:contactNumber,externalReference:z.string().trim().max(160).optional(),customFields:customValues.optional()}).strict();
const patchBody=z.strictObject({status:status.optional(),assigneeId:z.uuid().nullable().optional()}).refine(value=>Object.keys(value).length>0,'Supply a status or assigneeId.');
const scoped=(workspace:string,environment:string)=>and(eq(tickets.workspace,workspace),eq(tickets.env,environment));
const columns={id:tickets.publicId,environment:tickets.env,subject:tickets.subject,priority:tickets.priority,status:tickets.status,source:tickets.source,assigneeId:tickets.assigneeId,createdAt:tickets.createdAt,updatedAt:tickets.updatedAt};
const notFound=()=>new ORPCError('NOT_FOUND',{message:'Ticket not found.'});
const tagged={tags:['Tickets'],inputStructure:'detailed'} as const;

export const clientTickets={
 list:permission('tickets:read').route({...tagged,method:'GET',path,summary:'List tickets',description:'Requires tickets:read and access to the environment. Supports offset pagination and optional status filtering.'})
  .input(z.object({params:environmentParams,query:pagination.extend({status:status.optional()})})).output(z.object({items:z.array(summary),nextOffset:z.number().int().nullable()})).handler(async({context,input:{params,query}})=>{
   const {key}=context,env=await clientEnvironment(key,params.environment);
   const rows=await db.select(columns).from(tickets).where(and(scoped(key.workspace,env),query.status?eq(tickets.status,query.status):undefined)).orderBy(desc(tickets.updatedAt),desc(tickets.publicId)).limit(query.limit+1).offset(query.offset);
   return {items:rows.slice(0,query.limit).map(row=>({...row,id:publicId(row.id)})),nextOffset:rows.length>query.limit?query.offset+query.limit:null};
  }),
 create:permission('tickets:create').route({...tagged,method:'POST',path,successStatus:201,summary:'Create a ticket',description:'Requires tickets:create and write access to the environment. Reuse the same Idempotency-Key on retry; an identical replay returns the original ticket with replayed=true. Contact ID must belong to this workspace.'})
  .input(z.object({params:environmentParams,headers:z.object({'idempotency-key':z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/)}),body:createBody})).output(receipt).handler(async({context,input:{params,headers,body}})=>{
   const {key}=context,env=await clientEnvironment(key,params.environment,true),workspace=key.workspace;
   // v1 keys cannot contain '~'; retries cannot collide with legacy intake.
   const retry=`~v2:${headers['idempotency-key']}`;
   const customFields=body.customFields&&Object.keys(body.customFields).length?Object.fromEntries(Object.entries(body.customFields).sort(([a],[b])=>a<b?-1:a>b?1:0)):undefined;
   const payloadHash=digest(JSON.stringify({...body,customFields}));
   const prior=()=>db.select({id:tickets.publicId,createdAt:tickets.createdAt,payloadHash:tickets.payloadHash}).from(tickets).where(and(scoped(workspace,env),eq(tickets.retry,retry))).limit(1);
   function replay(row:Awaited<ReturnType<typeof prior>>[number]){
    if(row.payloadHash!==payloadHash)throw new ORPCError('CONFLICT',{message:'Idempotency key already used with a different payload.'});
    return {id:publicId(row.id),environment:env,createdAt:row.createdAt,replayed:true};
   }
   const [found]=await prior();if(found)return replay(found);
   const customer=await requireContact(workspace,body.customerContactId);
   const invalid=await customFieldError(workspace,customFields);
   if(invalid)throw new ORPCError('BAD_REQUEST',{message:invalid});
   const id=crypto.randomUUID(),createdAt=new Date().toISOString();
   try{await db.batch([db.insert(tickets).values({id,workspace,env,subject:body.subject,description:body.description,priority:body.priority,contact:body.contact,externalReference:body.externalReference,customerContactId:customer.key,customFields,retry,payloadHash,source:'manual',createdAt,updatedAt:createdAt}),
    db.insert(events).values({id:crypto.randomUUID(),ticketId:id,actor:`Client API (${key.id})`,body:'Created this ticket via the client API.',createdAt})]);}
   catch(error){const [winner]=await prior();if(winner)return replay(winner);throw error;}
   return {id:await getTicketNumber(id),environment:env,createdAt,replayed:false};
  }),
 detail:permission('tickets:read').route({...tagged,method:'GET',path:`${path}/{ticketId}`,summary:'View a ticket',description:'Requires tickets:read. Transcript and internal notes are not returned here.'})
  .input(z.object({params:ticketPath})).output(detail).handler(async({context,input:{params}})=>{
   const {key}=context,env=await clientEnvironment(key,params.environment);
   const [row]=await db.select({...columns,description:tickets.description,externalReference:tickets.externalReference,customerContactId:customerContacts.publicId,customFields:tickets.customFields}).from(tickets)
    .leftJoin(customerContacts,and(eq(tickets.customerContactId,customerContacts.id),eq(customerContacts.workspace,key.workspace))).where(and(scoped(key.workspace,env),eq(tickets.publicId,params.ticketId))).limit(1);
   if(!row)throw notFound();
   return {...row,id:publicId(row.id)};
  }),
 update:permission('tickets:update').route({...tagged,method:'PATCH',path:`${path}/{ticketId}`,summary:'Update ticket status or assignee',description:'Requires tickets:update. Use assigneeId=null to unassign. A new assignee must be active and have access to this environment.'})
  .input(z.object({params:ticketPath,body:patchBody})).output(z.object({ok:z.boolean()})).handler(async({context,input:{params,body}})=>{
   const {key}=context,env=await clientEnvironment(key,params.environment,true);
   return changeTicket({workspace:key.workspace,env,id:params.ticketId,...body},`Client API (${key.id})`);
  }),
 transcript:permission('transcripts:read').route({...tagged,tags:['Transcripts'],method:'GET',path:`${path}/{ticketId}/transcript`,summary:'Read the conversation transcript',description:'Requires the separate transcripts:read permission and access to the environment. Returns 404 if the ticket or transcript is absent.'})
  .input(z.object({params:ticketPath})).output(chat).handler(async({context,input:{params}})=>{
   const {key}=context,env=await clientEnvironment(key,params.environment);
   const [row]=await db.select({transcript:tickets.transcript}).from(tickets).where(and(scoped(key.workspace,env),eq(tickets.publicId,params.ticketId))).limit(1);
   if(!row?.transcript)throw new ORPCError('NOT_FOUND',{message:'Transcript not found.'});
   return {...row.transcript,messages:[...row.transcript.messages].sort((a,b)=>Date.parse(a.sentAt)-Date.parse(b.sentAt))};
  }),
};
