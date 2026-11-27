import { and, asc, eq, like, or, sql } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { db } from '../database';
import { contactNumber, publicId } from '../database/numeric-ids';
import { customerContacts, tickets } from '../database/schema';
import { admin, authed, digest, requireWorkspace } from '../middleware/session';
import { envKey, requireEnvironment } from './environments';

const workspace = z.object({workspace:z.string().min(1).max(100)});
const scope = workspace.extend({env:envKey});
const identify={id:customerContacts.publicId,name:customerContacts.name,email:customerContacts.email,unverified:customerContacts.unverified};
const profile={firstName:customerContacts.firstName,lastName:customerContacts.lastName,primaryPhone:customerContacts.primaryPhone,secondaryEmail:customerContacts.secondaryEmail,secondaryPhone:customerContacts.secondaryPhone,notificationPreference:customerContacts.notificationPreference};
const phone=z.string().trim().max(32).regex(/^\+?[0-9(). -]+$/, 'Enter a valid phone number.').refine(value=>{
 const length=value.replace(/\D/g,'').length;return length>=7&&length<=15;
},'Enter a phone number with 7 to 15 digits.');
const email=z.string().trim().max(160).toLowerCase().pipe(z.email());
const contactInput=workspace.extend({
 id:contactNumber.optional(),firstName:z.string().trim().min(1).max(80),lastName:z.string().trim().min(1).max(80),
 primaryEmail:email.optional(),primaryPhone:phone.optional(),secondaryEmail:email.optional(),secondaryPhone:phone.optional(),
 notificationPreference:z.enum(['sms','email']),
}).superRefine((value,ctx)=>{
 if(value.notificationPreference==='email'&&!value.primaryEmail)ctx.addIssue({code:'custom',path:['primaryEmail'],message:'Primary email is required for email notifications.'});
 if(value.notificationPreference==='sms'&&!value.primaryPhone)ctx.addIssue({code:'custom',path:['primaryPhone'],message:'Primary phone number is required for SMS notifications.'});
});
const normalized=<T extends {id:number|null}>(row:T)=>({...row,id:publicId(row.id)});
export async function findContact(workspace:string,key:string){
 const [row]=await db.select(identify).from(customerContacts).where(and(eq(customerContacts.workspace,workspace),eq(customerContacts.id,key))).limit(1);
 return row?normalized(row):null;
}
export async function findContactKey(workspace:string,id:number){
 const [record]=await db.select({key:customerContacts.id,name:customerContacts.name,unverified:customerContacts.unverified}).from(customerContacts)
  .where(and(eq(customerContacts.workspace,workspace),eq(customerContacts.publicId,id))).limit(1);
 return record??null;
}
export async function requireContact(workspace:string,id:number){
 const record=await findContactKey(workspace,id);
 if(!record||record.unverified)throw new ORPCError('BAD_REQUEST',{message:'Select a known customer contact in this workspace.'});
 return record;
}
export async function intakeContact(workspace:string,id:number|undefined,raw:string|undefined){
 if(id!==undefined){const record=await findContactKey(workspace,id);if(record&&!record.unverified)return record.key;}
 if(raw){
  const [row]=await db.select({id:customerContacts.id}).from(customerContacts).where(and(eq(customerContacts.workspace,workspace),eq(customerContacts.email,raw.trim().toLowerCase()))).limit(1);
  if(row)return row.id;
 }
 const fallback=`unverified-${digest(workspace).slice(0,32)}`;
 await db.insert(customerContacts).values({id:fallback,workspace,name:'Unverified contact',unverified:true,createdAt:new Date().toISOString()}).onConflictDoNothing();
 return fallback;
}
const match=(q:string,includeSecondary=false)=>{const term=`%${q.trim()}%`;return q.trim()?or(like(sql`CAST(${customerContacts.publicId} AS TEXT)`,term),like(customerContacts.name,term),like(customerContacts.email,term),includeSecondary?like(customerContacts.secondaryEmail,term):undefined):undefined;};
export const customers={
 list:admin.input(scope.extend({q:z.string().max(160).default(''),offset:z.number().int().min(0).max(1_000_000).default(0)})).handler(async({context,input})=>{
  await requireEnvironment(context.actor,input.workspace,input.env);
  const filter=and(eq(customerContacts.workspace,input.workspace),match(input.q,true));
  const [rows,total]=await Promise.all([
   db.select({...identify,...profile,ticketCount:db.$count(tickets,and(eq(tickets.workspace,input.workspace),eq(tickets.env,input.env),eq(tickets.customerContactId,customerContacts.id)))}).from(customerContacts).where(filter).orderBy(asc(customerContacts.unverified),asc(customerContacts.name),asc(customerContacts.id)).limit(25).offset(input.offset),
   db.$count(customerContacts,filter),
  ]);
  return {rows:rows.map(normalized),total};
 }),
 choices:authed.input(scope.extend({q:z.string().max(160).default('')})).handler(async({context,input})=>{
  await requireEnvironment(context.actor,input.workspace,input.env);
  const rows=await db.select(identify).from(customerContacts).where(and(eq(customerContacts.workspace,input.workspace),eq(customerContacts.unverified,false),match(input.q))).orderBy(asc(customerContacts.name),asc(customerContacts.id)).limit(31);
  return {items:rows.slice(0,30).map(normalized),hasMore:rows.length>30};
 }),
 save:admin.input(contactInput).handler(async({context,input})=>{
  await requireWorkspace(context.actor.id,input.workspace);
  const key=input.id===undefined?crypto.randomUUID():(await requireContact(input.workspace,input.id)).key;
  const values={name:`${input.firstName} ${input.lastName}`,firstName:input.firstName,lastName:input.lastName,email:input.primaryEmail??null,primaryPhone:input.primaryPhone??null,secondaryEmail:input.secondaryEmail??null,secondaryPhone:input.secondaryPhone??null,notificationPreference:input.notificationPreference};
  try{
   if(input.id!==undefined){
    const [updated]=await db.update(customerContacts).set(values).where(and(eq(customerContacts.workspace,input.workspace),eq(customerContacts.id,key))).returning({id:customerContacts.publicId});
    if(!updated)throw new ORPCError('NOT_FOUND',{message:'Contact no longer exists in this workspace.'});
    return {id:publicId(updated.id)};
   }
   await db.insert(customerContacts).values({id:key,workspace:input.workspace,...values,createdAt:new Date().toISOString()});
  }catch(e){
   if(/UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE/.test(String(e)))throw new ORPCError('CONFLICT',{message:'A contact with that primary email already exists in this workspace.'});
   throw e;
  }
  return {id:(await findContact(input.workspace,key))!.id};
 }),
 remove:admin.input(workspace.extend({id:contactNumber})).handler(async({context,input})=>{
  await requireWorkspace(context.actor.id,input.workspace);
  return db.transaction(async tx=>{
   const match=and(eq(customerContacts.workspace,input.workspace),eq(customerContacts.publicId,input.id));
   const [contact]=await tx.select({key:customerContacts.id,unverified:customerContacts.unverified}).from(customerContacts).where(match).limit(1);
   if(!contact)throw new ORPCError('NOT_FOUND',{message:'Contact not found in this workspace.'});
   if(contact.unverified)throw new ORPCError('CONFLICT',{message:'The system contact cannot be deleted.'});
   await tx.update(tickets).set({customerContactId:null}).where(and(eq(tickets.workspace,input.workspace),eq(tickets.customerContactId,contact.key)));
   await tx.delete(customerContacts).where(match);
   return {ok:true};
  });
 }),
};
