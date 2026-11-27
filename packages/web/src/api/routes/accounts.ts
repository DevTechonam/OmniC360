import { and, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import { z } from 'zod';
import { ORPCError } from '@orpc/server';
import { base } from '../__core/app';
import { db } from '../database';
import { memberships,sessions,users,workspaces } from '../database/schema';
import { admin,authed,digest,hashPassword,requireWorkspace,secret,verifyPassword } from '../middleware/session';
const workspace=z.object({workspace:z.string().min(1).max(100)});
const username=z.string().trim().toLowerCase().min(3).max(254);
const password=z.string().min(12).max(128);
const tokenSchema=z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const previewInvites=()=>process.env.NODE_ENV==='development'&&process.env.OMNI_PREVIEW_INVITES==='yes';
function requirePreviewInvites(){
 if(!previewInvites())throw new ORPCError('SERVICE_UNAVAILABLE',{message:'Email delivery is not configured. Test verification links are available only in the preview.'});
}
export const invitation=()=>{const token=secret();return {token,values:{verificationHash:digest(token),verificationExpires:Date.now()+24*60*60*1000}};};
export const accounts={
  login:base.input(z.object({username,password:z.string().min(1).max(128)})).handler(async ({input})=>{
    const [user]=await db.select().from(users).where(eq(users.username,input.username)).limit(1);
    if(!verifyPassword(input.password,user?.passwordHash)||!user||user.status!=='active') throw new ORPCError('UNAUTHORIZED',{message:'Username or password is incorrect.'});
    const token=secret(); await db.batch([
      db.delete(sessions).where(lt(sessions.expires,Date.now())),
      db.insert(sessions).values({hash:digest(token),userId:user.id,expires:Date.now()+8*60*60*1000}),
    ]);
    return {token};
  }),
  me:authed.handler(async ({context})=>({actor:context.actor,workspaces:await db.select({id:workspaces.id,name:workspaces.name}).from(workspaces)
    .innerJoin(memberships,eq(memberships.workspace,workspaces.id)).where(eq(memberships.userId,context.actor.id)).orderBy(workspaces.name)})),
  logout:authed.handler(async ({context})=>{await db.delete(sessions).where(eq(sessions.hash,context.hash));return {ok:true};}),
  roster:admin.input(workspace).handler(async ({context,input})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    return db.select({id:users.id,name:users.name,username:users.username,email:users.email,status:users.status,role:users.role,environmentAccess:memberships.environmentAccess}).from(users).innerJoin(memberships,eq(users.id,memberships.userId))
      .where(eq(memberships.workspace,input.workspace)).orderBy(users.name);
  }),
  createAgent:admin.input(workspace.extend({email:z.string().trim().max(254).toLowerCase().pipe(z.email()),role:z.enum(['agent','developer','tester']).default('agent'),name:z.string().trim().min(1).max(100)})).handler(async ({context,input})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    requirePreviewInvites();
    const id=crypto.randomUUID(),invite=invitation();
    try{await db.batch([db.insert(users).values({id,username:input.email,email:input.email,name:input.name,passwordHash:hashPassword(secret()),role:input.role,status:'pending',...invite.values}),
      db.insert(memberships).values({userId:id,workspace:input.workspace})]);}
    catch(error){if(String(error).includes('UNIQUE')||String((error as Error).cause).includes('UNIQUE')) throw new ORPCError('CONFLICT',{message:'An account already uses that email. Check the team roster before inviting again.'});throw error;}
    return {verificationToken:invite.token};
  }),
  renewInvitation:admin.input(workspace.extend({userId:z.uuid()})).handler(async({context,input})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    requirePreviewInvites();
    const invite=invitation();
    const [row]=await db.update(users).set(invite.values).where(and(eq(users.id,input.userId),eq(users.status,'pending'),ne(users.role,'admin'),
      eq(users.id,db.select({userId:memberships.userId}).from(memberships).where(and(eq(memberships.workspace,input.workspace),eq(memberships.userId,input.userId))).limit(1)))).returning({email:users.email});
    if(!row?.email)throw new ORPCError('NOT_FOUND',{message:'No pending invitation in this workspace.'});
    return {verificationToken:invite.token,email:row.email};
  }),
  verifyInvitation:base.input(z.object({token:tokenSchema,password})).handler(async({input})=>{
    const hash=digest(input.token);
    const match=()=>and(eq(users.status,'pending'),ne(users.role,'admin'),eq(users.verificationHash,hash),gt(users.verificationExpires,Date.now()));
    const invalid=()=>new ORPCError('BAD_REQUEST',{message:'This verification link is invalid, expired, or already used. Ask your admin for a new link.'});
    const [pending]=await db.select({id:users.id}).from(users).where(match()).limit(1);
    if(!pending)throw invalid();
    const passwordHash=hashPassword(input.password);
    const [activated]=await db.update(users).set({status:'active',verifiedAt:new Date().toISOString(),verificationHash:null,verificationExpires:null,passwordHash})
      .where(and(eq(users.id,pending.id),match())).returning({id:users.id});
    if(!activated)throw invalid();
    return {ok:true};
  }),
  grantAgent:admin.input(workspace.extend({agentId:z.string().uuid()})).handler(async ({context,input})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    await db.transaction(async tx=>{
      const own=tx.select({workspace:memberships.workspace}).from(memberships).where(eq(memberships.userId,context.actor.id));
      const [shared]=await tx.select({id:users.id}).from(users).innerJoin(memberships,eq(memberships.userId,users.id))
        .where(and(eq(users.id,input.agentId),ne(users.role,'admin'),ne(users.status,'inactive'),inArray(memberships.workspace,own))).limit(1);
      if(!shared) throw new ORPCError('NOT_FOUND');
      await tx.insert(memberships).values({userId:input.agentId,workspace:input.workspace}).onConflictDoNothing();
    });
    return {ok:true};
  }),
  removeStaff:admin.input(workspace.extend({userId:z.uuid()})).handler(async ({context,input})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    return db.transaction(async tx=>{
      const member=and(eq(memberships.userId,input.userId),eq(memberships.workspace,input.workspace));
      const [staff]=await tx.select({id:users.id}).from(users).innerJoin(memberships,eq(memberships.userId,users.id))
        .where(and(member,ne(users.role,'admin'))).limit(1);
      if(!staff)throw new ORPCError('NOT_FOUND',{message:'Staff member not found in this workspace.'});
      await tx.delete(memberships).where(member);
      const [remaining]=await tx.select({workspace:memberships.workspace}).from(memberships).where(eq(memberships.userId,staff.id)).limit(1);
      if(!remaining){
        // Retain the account record for ticket references, but invalidate access and any invitation.
        await tx.update(users).set({status:'inactive',verificationHash:null,verificationExpires:null}).where(eq(users.id,staff.id));
        await tx.delete(sessions).where(eq(sessions.userId,staff.id));
      }
      return {ok:true};
    });
  }),
};
