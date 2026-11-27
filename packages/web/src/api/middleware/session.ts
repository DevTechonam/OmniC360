import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { base } from '../__core/app';
import { db } from '../database';
import { memberships, sessions, users } from '../database/schema';
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const secret = () => randomBytes(32).toString('base64url');
export function hashPassword(password: string) {
  const salt=secret(); return `${salt}:${scryptSync(password,salt,64).toString('hex')}`;
}
const dummy = hashPassword(secret());
export function verifyPassword(password:string, stored?:string) {
  const [salt,hash]=(stored??dummy).split(':');
  return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(hash,'hex')) && Boolean(stored);
}
export const bearer = (headers:Headers) => /^Bearer ([a-zA-Z0-9_-]{20,128})$/i.exec(headers.get('authorization')??'')?.[1];
export const authed=base.use(async ({context,next})=>{
  const token=bearer(context.headers);
  if(!token) throw new ORPCError('UNAUTHORIZED');
  const hash=digest(token);
  const [actor]=await db.select({id:users.id,name:users.name,username:users.username,role:users.role}).from(sessions)
    .innerJoin(users,eq(users.id,sessions.userId)).where(and(eq(sessions.hash,hash),gt(sessions.expires,Date.now()),eq(users.status,'active'))).limit(1);
  if(!actor) throw new ORPCError('UNAUTHORIZED');
  return next({context:{actor,hash}});
});
export const admin=authed.use(({context,next})=>{
  if(context.actor.role!=='admin') throw new ORPCError('FORBIDDEN',{message:'Administrator access required.'});
  return next();
});
export async function requireWorkspace(userId:string,workspace:string){
  const [found]=await db.select().from(memberships).where(and(eq(memberships.userId,userId),eq(memberships.workspace,workspace))).limit(1);
  if(!found) throw new ORPCError('NOT_FOUND',{message:'Workspace not found.'});
  return found;
}
