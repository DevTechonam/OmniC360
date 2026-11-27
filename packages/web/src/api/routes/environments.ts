import {and,asc,eq} from 'drizzle-orm';
import {ORPCError} from '@orpc/server';
import {z} from 'zod';
import {db} from '../database';
import {memberships,users,workspaceEnvironments} from '../database/schema';
import {admin,authed,requireWorkspace} from '../middleware/session';

export const envKey=z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);
const workspaceInput=z.object({workspace:z.string().min(1).max(100)});
const settings=z.object({key:envKey,name:z.string().trim().min(1).max(60),enabled:z.boolean()});
export type Role=typeof users.$inferSelect.role;
const defaults=[{key:'dev',name:'Development',enabled:true},{key:'qa',name:'QA',enabled:true},{key:'prod',name:'Production',enabled:true}];
const defaultAccess={agent:'prod',developer:'dev',tester:'qa'};
export function hasAccess(role:Role,access:string[]|null,key:string){
 return role==='admin'||(access??[defaultAccess[role]]).includes(key);
}
export async function listEnvironments(workspace:string){
 const rows=await db.select({key:workspaceEnvironments.key,name:workspaceEnvironments.name,enabled:workspaceEnvironments.enabled}).from(workspaceEnvironments).where(eq(workspaceEnvironments.workspace,workspace)).orderBy(asc(workspaceEnvironments.key));
 return [...defaults.map(d=>rows.find(r=>r.key===d.key)??d),...rows.filter(r=>!defaults.some(d=>d.key===r.key))];
}
export async function requireEnvironment(actor:{id:string;role:Role},workspace:string,key:string,write=false){
 const member=await requireWorkspace(actor.id,workspace);
 const env=(await listEnvironments(workspace)).find(d=>d.key===key);
 if(!env||!hasAccess(actor.role,member.environmentAccess,key)||(!env.enabled&&actor.role!=='admin'))throw new ORPCError('NOT_FOUND',{message:'Environment not available.'});
 if(write&&!env.enabled)throw new ORPCError('FORBIDDEN',{message:'This environment is disabled and read-only.'});
 return env;
}
export const environments={
 list:authed.input(workspaceInput).handler(async({context,input})=>{
  const m=await requireWorkspace(context.actor.id,input.workspace);
  const rows=await listEnvironments(input.workspace);
  return context.actor.role==='admin'?rows:rows.filter(d=>d.enabled&&hasAccess(context.actor.role,m.environmentAccess,d.key));
 }),
 save:admin.input(workspaceInput.merge(settings).extend({create:z.boolean()})).handler(async({context,input})=>{
  const {workspace,key,name,enabled,create}=input;
  await requireWorkspace(context.actor.id,workspace);
  const rows=await listEnvironments(workspace),exists=rows.some(x=>x.key===key);
  if(create&&exists)throw new ORPCError('CONFLICT',{message:'That environment key already exists.'});
  if(!create&&!exists)throw new ORPCError('NOT_FOUND');
  if(create&&rows.length>=30)throw new ORPCError('BAD_REQUEST',{message:'A workspace can have up to 30 environments.'});
  const insert=db.insert(workspaceEnvironments).values({workspace,key,name,enabled});
  const target=[workspaceEnvironments.workspace,workspaceEnvironments.key];
  const [saved]=await (create?insert.onConflictDoNothing({target}):insert.onConflictDoUpdate({target,set:{name,enabled}})).returning({key:workspaceEnvironments.key});
  if(!saved)throw new ORPCError('CONFLICT',{message:'That environment key already exists.'});
  return saved;
 }),
 setAccess:admin.input(workspaceInput.extend({userId:z.string().uuid(),keys:z.array(envKey).max(30).nullable()})).handler(async({context,input})=>{
  const {workspace,userId,keys}=input;
  await requireWorkspace(context.actor.id,workspace);
  const [target]=await db.select({role:users.role}).from(memberships).innerJoin(users,eq(users.id,memberships.userId)).where(and(eq(memberships.workspace,workspace),eq(memberships.userId,userId))).limit(1);
  if(!target||target.role==='admin')throw new ORPCError('NOT_FOUND',{message:'Non-admin workspace member not found.'});
  const available=new Set((await listEnvironments(workspace)).map(x=>x.key));
  if(keys?.some(key=>!available.has(key)))throw new ORPCError('BAD_REQUEST',{message:'Choose environments from this workspace.'});
  await db.update(memberships).set({environmentAccess:keys===null?null:[...new Set(keys)]}).where(and(eq(memberships.workspace,workspace),eq(memberships.userId,userId)));
  return {ok:true};
 }),
};
