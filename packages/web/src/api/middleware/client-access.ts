import { and, eq, gt, isNull } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { base } from '../__core/app';
import { db } from '../database';
import { prepareClientAccess } from '../database/client-access';
import { clientKeys } from '../database/schema';
import { bearer,digest } from './session';
import { listEnvironments } from '../routes/environments';

export const clientScopes=['staff:read','staff:invite','staff:update','staff:deactivate','tickets:create','tickets:read','tickets:update','transcripts:read'] as const;
export type ClientScope=typeof clientScopes[number];
export type ClientKey=Pick<typeof clientKeys.$inferSelect,'id'|'workspace'|'scopes'|'environments'>;
export async function authenticateClient(headers:Headers):Promise<ClientKey|null>{
 const token=bearer(headers);
 if(!token||!/^omni_v2_[A-Za-z0-9_-]{43}$/.test(token))return null;
 await prepareClientAccess();
 const [key]=await db.select({id:clientKeys.id,workspace:clientKeys.workspace,scopes:clientKeys.scopes,environments:clientKeys.environments}).from(clientKeys)
  .where(and(eq(clientKeys.hash,digest(token)),gt(clientKeys.expiresAt,Date.now()),isNull(clientKeys.revokedAt))).limit(1);
 return key??null;
}
export const clientBase=base.$context<{headers:Headers;key:ClientKey}>();
export const permission=(scope:ClientScope)=>clientBase.use(({context,next})=>{
 if(!context.key.scopes.includes(scope))throw new ORPCError('FORBIDDEN',{message:`This key does not have the ${scope} permission.`});
 return next();
}).errors({BAD_REQUEST:{},UNAUTHORIZED:{},FORBIDDEN:{},NOT_FOUND:{},CONFLICT:{},PAYLOAD_TOO_LARGE:{}});
export const environmentParams=z.object({environment:z.string().regex(/^[a-z][a-z0-9-]{0,31}$/)});
export async function clientEnvironment(key:ClientKey,environment:string,write=false){
 if(!key.environments.includes(environment))throw new ORPCError('FORBIDDEN',{message:'This key does not have access to this environment.'});
 const match=(await listEnvironments(key.workspace)).find(row=>row.key===environment);
 if(!match)throw new ORPCError('NOT_FOUND',{message:'Environment not found.'});
 if(write&&!match.enabled)throw new ORPCError('FORBIDDEN',{message:'This environment is read-only.'});
 return match.key;
}
export const pagination=z.object({limit:z.coerce.number().int().min(1).max(100).default(25),offset:z.coerce.number().int().min(0).max(1000000).default(0)});
