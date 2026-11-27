import {and,eq} from 'drizzle-orm';
import { z } from 'zod';
import type { Context } from 'hono';
import {db} from '../database';
import {events,keys,tickets} from '../database/schema';
import {bearer,digest} from '../middleware/session';
import {findContactKey,intakeContact} from './customers';
import {fields,getTicketNumber} from './tickets';
import {envKey,listEnvironments} from './environments';
import {customFieldError,customValues} from './ticket-settings';
import {contactNumber,publicId} from '../database/numeric-ids';
const schema=fields.extend({source:z.enum(['chatbot','ivr']),customer_contact_id:contactNumber.optional(),external_reference:z.string().trim().max(160).optional(),custom_fields:customValues.optional()}).strict();
export async function intake(c:Context){
  c.header('Cache-Control','no-store');
  const token=bearer(c.req.raw.headers);
  if(!token) return c.json({detail:'Invalid integration key'},401);
  const env=envKey.safeParse(c.req.header('X-Environment'));
  const retry=c.req.header('Idempotency-Key');
  if(!env.success||!retry||!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(retry)) return c.json({detail:'Supply an environment key in X-Environment and a valid Idempotency-Key.'},422);
  const [key]=await db.select().from(keys).where(and(eq(keys.hash,digest(token)),eq(keys.env,env.data))).limit(1);
  if(!key) return c.json({detail:'Invalid integration key'},401);
  const parsed=schema.safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) return c.json({detail:'Invalid ticket payload.'},422);
  const {custom_fields,...p}=parsed.data;
  const values=custom_fields&&Object.keys(custom_fields).length?Object.fromEntries(Object.keys(custom_fields).sort().map(key=>[key,custom_fields[key]])):undefined;
  // Without custom values this serializes exactly like the legacy payload.
  const hash=digest(JSON.stringify({...p,custom_fields:values})), id=crypto.randomUUID(), now=new Date().toISOString();
  const prior=()=>db.select({id:tickets.publicId,createdAt:tickets.createdAt,payloadHash:tickets.payloadHash}).from(tickets).where(and(eq(tickets.workspace,key.workspace),eq(tickets.env,key.env),eq(tickets.retry,retry))).limit(1);
  const reply=async(row:{id:number|null;createdAt:string;payloadHash:string|null})=>{
    let same=row.payloadHash===hash;
    // A pre-cutover retry can still replay by sending the migrated contact number instead of its old UUID.
    if(!same&&p.customer_contact_id!==undefined){
      const oldContact=await findContactKey(key.workspace,p.customer_contact_id);
      if(oldContact&&!oldContact.unverified)same=row.payloadHash===digest(JSON.stringify({...p,customer_contact_id:oldContact.key,custom_fields:values}));
    }
    return same?c.json({id:publicId(row.id),environment:key.env,created_at:row.createdAt},200):c.json({detail:'Idempotency key already used with a different payload'},409);
  };
  const [existing]=await prior();if(existing) return reply(existing);
  const target=(await listEnvironments(key.workspace)).find(x=>x.key===key.env);
  if(!target?.enabled)return c.json({detail:'This environment is unavailable for new tickets.'},403);
  const invalid=await customFieldError(key.workspace,values);
  if(invalid)return c.json({detail:invalid},422);
  const customerContactId=await intakeContact(key.workspace,p.customer_contact_id,p.contact);
  try{await db.batch([db.insert(tickets).values({id,workspace:key.workspace,env:key.env,retry,payloadHash:hash,subject:p.subject,description:p.description,priority:p.priority,contact:p.contact,customerContactId,externalReference:p.external_reference,customFields:values,source:p.source,createdAt:now,updatedAt:now}),
    db.insert(events).values({id:crypto.randomUUID(),ticketId:id,actor:'Integration',body:`Escalation received via ${p.source==='ivr'?'IVR':'chatbot'}.`,createdAt:now})]);}
  catch(error){const [winner]=await prior();if(winner) return reply(winner);throw error;}
  return c.json({id:await getTicketNumber(id),environment:key.env,created_at:now},201);
}
