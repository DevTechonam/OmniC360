import {and,eq} from '../packages/web/node_modules/drizzle-orm';
import {db} from '../packages/web/src/api/database';
import {events,serviceRevisions,ticketMilestones,tickets,workspaceEnvironments} from '../packages/web/src/api/database/schema';
if(process.env.NODE_ENV==='production'||process.env.OMNI_SERVICE_TEST_FIXTURE!=='yes')throw new Error('Fixtures are opt-in and disabled in production');
const [action,env]=Bun.argv.slice(2);
if(!/^svc-test-[a-z0-9]{8}$/.test(env??''))throw new Error('Temporary test environment required');
const workspace='northstar-demo';
const scope=and(eq(tickets.workspace,workspace),eq(tickets.env,env));
if(action==='overdue'){
 const [r]=await db.select().from(serviceRevisions).where(and(eq(serviceRevisions.workspace,workspace),eq(serviceRevisions.env,env),eq(serviceRevisions.section,'sla'))).limit(1);
 if(!r)throw new Error('Set a test SLA first');
 const now=Date.now(),createdAt=new Date(now-120*60_000).toISOString();
 await db.batch([db.update(serviceRevisions).set({createdAt:new Date(now-121*60_000).toISOString()}).where(eq(serviceRevisions.id,r.id)),
 db.insert(tickets).values({id:`TEST-${env}`,workspace,env,subject:'Fixture overdue ticket',description:'Temporary browser-test data',priority:'urgent',source:'manual',createdAt,updatedAt:createdAt})]);
}else if(action==='cleanup'){
 const rows=await db.select({id:tickets.id}).from(tickets).where(scope);
 for(const {id} of rows){await db.delete(events).where(eq(events.ticketId,id));await db.delete(ticketMilestones).where(eq(ticketMilestones.ticketId,id));}
 await db.batch([db.delete(tickets).where(scope),db.delete(serviceRevisions).where(and(eq(serviceRevisions.workspace,workspace),eq(serviceRevisions.env,env))),
 db.delete(workspaceEnvironments).where(and(eq(workspaceEnvironments.workspace,workspace),eq(workspaceEnvironments.key,env)))]);
}else throw new Error('Unknown fixture action');
