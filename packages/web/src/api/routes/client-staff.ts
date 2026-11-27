import { and, asc, eq, ne } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { db } from '../database';
import { memberships,sessions,users } from '../database/schema';
import { pagination,permission } from '../middleware/client-access';
import { hashPassword,secret } from '../middleware/session';
import { invitation } from './accounts';
import { envKey,listEnvironments } from './environments';

const role=z.enum(['agent','developer','tester']);
const environmentAccess=z.array(envKey).max(30).nullable().describe('null uses the role default; [] grants no environments.');
const staff=z.object({id:z.uuid(),name:z.string(),email:z.email().nullable(),username:z.string(),role,status:z.enum(['pending','active','inactive']),environmentAccess,invitationStatus:z.enum(['pending','expired','accepted','cancelled','not_invited'])});
const staffPath=z.object({userId:z.uuid()});
const inviteBody=z.strictObject({name:z.string().trim().min(1).max(100),email:z.string().trim().max(254).toLowerCase().pipe(z.email()),role:role.default('agent'),environmentAccess:environmentAccess.optional()});
const patchBody=z.strictObject({role:role.optional(),environmentAccess:environmentAccess.optional()}).refine(value=>Object.keys(value).length>0,'Supply a role or environmentAccess.');
const staffColumns={id:users.id,name:users.name,email:users.email,username:users.username,role:users.role,status:users.status,verifiedAt:users.verifiedAt,verificationExpires:users.verificationExpires,environmentAccess:memberships.environmentAccess};
const queryStaff=(connection:Pick<typeof db,'select'>,workspace:string,id?:string)=>connection.select(staffColumns).from(users).innerJoin(memberships,eq(memberships.userId,users.id)).where(and(eq(memberships.workspace,workspace),ne(users.role,'admin'),id?eq(users.id,id):undefined));
function staffView({verificationExpires,verifiedAt,...row}:Awaited<ReturnType<typeof queryStaff>>[number]):z.infer<typeof staff>{
 return {...row,role:role.parse(row.role),invitationStatus:row.status==='pending'?(verificationExpires!==null&&verificationExpires>Date.now()?'pending':'expired'):verifiedAt?'accepted':row.status==='inactive'?'cancelled':'not_invited'};
}
const missing=()=>new ORPCError('NOT_FOUND',{message:'Staff account not found in this workspace.'});
async function accessFor(workspace:string,access:string[]|null|undefined){
 if(access===undefined||access===null)return access;
 const allowed=new Set((await listEnvironments(workspace)).map(env=>env.key));
 if(access.some(value=>!allowed.has(value)))throw new ORPCError('BAD_REQUEST',{message:'Choose environments from this workspace.'});
 return [...new Set(access)];
}
const shared=()=>new ORPCError('CONFLICT',{message:'This account belongs to multiple workspaces. A portal administrator must handle global role changes and deactivation.'});
const tagged={tags:['Staff'],inputStructure:'detailed'} as const;
export const clientStaff={
 list:permission('staff:read').route({...tagged,method:'GET',path:'/staff',summary:'List staff and invitation status',description:'Requires staff:read. Administrators are not included.'})
  .input(z.object({query:pagination})).output(z.object({items:z.array(staff),nextOffset:z.number().int().nullable()})).handler(async({context,input:{query}})=>{
   const rows=await queryStaff(db,context.key.workspace).orderBy(asc(users.name),asc(users.id)).limit(query.limit+1).offset(query.offset);
   return {items:rows.slice(0,query.limit).map(staffView),nextOffset:rows.length>query.limit?query.offset+query.limit:null};
  }),
 invite:permission('staff:invite').route({...tagged,method:'POST',path:'/staff',successStatus:201,summary:'Invite a staff member',description:'Requires staff:invite. Your system delivers the returned one-time setup path privately. No email is sent. The link expires after 24 hours.'})
  .input(z.object({body:inviteBody})).output(z.object({id:z.uuid(),status:z.literal('pending'),setupPath:z.string(),expiresAt:z.iso.datetime()})).handler(async({context,input:{body}})=>{
   const workspace=context.key.workspace;
   const access=await accessFor(workspace,body.environmentAccess);
   const id=crypto.randomUUID(),invite=invitation();
   try{await db.batch([db.insert(users).values({id,name:body.name,email:body.email,username:body.email,role:body.role,status:'pending',passwordHash:hashPassword(secret()),...invite.values}),
    db.insert(memberships).values({userId:id,workspace,environmentAccess:access})]);}
   catch(error){if(/UNIQUE/i.test(`${error} ${(error as Error).cause??''}`))throw new ORPCError('CONFLICT',{message:'An account already uses that email.'});throw error;}
   return {id,status:'pending' as const,setupPath:`/verify-account#${invite.token}`,expiresAt:new Date(invite.values.verificationExpires).toISOString()};
  }),
 update:permission('staff:update').route({...tagged,method:'PATCH',path:'/staff/{userId}',summary:'Change role or environment access',description:'Requires staff:update. Role changes are allowed only for accounts in a single workspace. Environment access applies to this workspace only.'})
  .input(z.object({params:staffPath,body:patchBody})).output(staff).handler(async({context,input:{params:{userId},body}})=>{
   const workspace=context.key.workspace,access=await accessFor(workspace,body.environmentAccess);
   return db.transaction(async tx=>{
    const [row]=await queryStaff(tx,workspace,userId).limit(1);
    if(!row)throw missing();
    if(row.status==='inactive')throw new ORPCError('CONFLICT',{message:'This account is inactive.'});
    if(body.role!==undefined&&body.role!==row.role){
     const [other]=await tx.select({workspace:memberships.workspace}).from(memberships).where(and(eq(memberships.userId,userId),ne(memberships.workspace,workspace))).limit(1);
     if(other)throw shared();
     await tx.update(users).set({role:body.role}).where(eq(users.id,userId));row.role=body.role;
    }
    if(access!==undefined){
     await tx.update(memberships).set({environmentAccess:access}).where(and(eq(memberships.userId,userId),eq(memberships.workspace,workspace)));row.environmentAccess=access;
    }
    return staffView(row);
   });
  }),
 deactivate:permission('staff:deactivate').route({...tagged,method:'DELETE',path:'/staff/{userId}',summary:'Deactivate a staff member',description:'Requires staff:deactivate. Revokes sessions and cancels pending invitations without deleting ticket history. Shared accounts cannot be deactivated by workspace keys.'})
  .input(z.object({params:staffPath})).output(staff).handler(async({context,input:{params:{userId}}})=>{
   const workspace=context.key.workspace;
   return db.transaction(async tx=>{
    const [row]=await queryStaff(tx,workspace,userId).limit(1);
    if(!row)throw missing();
    const [other]=await tx.select({workspace:memberships.workspace}).from(memberships).where(and(eq(memberships.userId,userId),ne(memberships.workspace,workspace))).limit(1);
    if(other)throw shared();
    await tx.update(users).set({status:'inactive',verificationHash:null,verificationExpires:null}).where(eq(users.id,userId));
    await tx.delete(sessions).where(eq(sessions.userId,userId));
    return staffView({...row,status:'inactive',verificationExpires:null});
   });
  }),
};
