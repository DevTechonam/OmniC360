import { OpenAPIHandler } from '@orpc/openapi/fetch';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { clientStaff } from './client-staff';
import { clientTickets } from './client-tickets';
import { authenticateClient } from '../middleware/client-access';

export const clientRouter={staff:clientStaff,tickets:clientTickets};
export const clientApi=new Hono();
const handler=new OpenAPIHandler(clientRouter);
clientApi.use('/api/v2/*',bodyLimit({maxSize:512*1024,onError:c=>c.json({defined:false,status:413,code:'PAYLOAD_TOO_LARGE',message:'Request exceeds 512 KiB.'},413,{'Cache-Control':'no-store'})}));
clientApi.use('/api/v2/*',async c=>{
 c.header('Cache-Control','no-store');
 const headers=c.req.raw.headers,key=await authenticateClient(headers);
 if(!key){c.header('WWW-Authenticate','Bearer');return c.json({defined:false,status:401,code:'UNAUTHORIZED',message:'Invalid, expired, or revoked client API key.'},401);}
 const {matched,response}=await handler.handle(c.req.raw,{prefix:'/api/v2',context:{headers,key}});
 if(!matched)return c.json({defined:false,status:404,code:'NOT_FOUND',message:'Endpoint not found.'},404);
 const result=new Response(response.body,response);
 result.headers.set('Cache-Control','no-store');
 return result;
});
