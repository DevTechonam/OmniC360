import { db } from '../packages/web/src/api/database';
import { users, workspaces, memberships, tickets, events, keys } from '../packages/web/src/api/database/schema';
import { digest, hashPassword } from '../packages/web/src/api/middleware/session';
if (process.env.NODE_ENV==='production'||process.env.OMNI_SEED_DEMO!=='yes') throw new Error('Demo seeding is opt-in and disabled in production.');
const password=process.env.OMNI_DEMO_PASSWORD;
if(!password||password.length<16) throw new Error('Set a demo password with at least 16 characters.');
const admin='11111111-1111-4111-8111-111111111111', agent='22222222-2222-4222-8222-222222222222';
const main='northstar-demo', second='lighthouse-demo';
await db.batch([
 db.insert(workspaces).values([{id:main,name:'Northstar Support'},{id:second,name:'Lighthouse Services'}]).onConflictDoNothing(),
 db.insert(users).values([{id:admin,username:'admin',name:'Morgan Ellis',role:'admin',passwordHash:hashPassword(password)}, {id:agent,username:'agent',name:'Jamie Chen',role:'agent',passwordHash:hashPassword(password)}]).onConflictDoNothing(),
 db.insert(memberships).values([{userId:admin,workspace:main},{userId:admin,workspace:second},{userId:agent,workspace:main}]).onConflictDoNothing(),
]);
const samples=[
 ['ESC-1048','Caller unable to reach billing','The caller selected billing twice but the IVR returned to the main menu. They requested a callback about a duplicate charge.','ivr','urgent','open',null,'dev',main],
 ['ESC-1047','Order tracking link returns an error','The chatbot could not provide tracking for an order that has already shipped. Please verify tracking with fulfillment.','chatbot','high','in_progress',agent,'dev',main],
 ['ESC-1045','Subscription cancellation confirmation missing','The customer cancelled yesterday but did not receive the confirmation email.','chatbot','normal','open',null,'dev',main],
 ['ESC-1043','Callback request from voice menu','Caller asked to speak to a specialist. Callback confirmed by the support team.','ivr','normal','resolved',agent,'dev',main],
 ['ESC-1042','Help article needed for invoice download','Agent shared the correct invoice download link and confirmed the issue was resolved.','chatbot','low','closed',agent,'dev',main],
 ['ESC-1041','Unable to update delivery address','The chatbot handed off a customer trying to change the shipping address on an open order.','chatbot','normal','open',null,'dev',main],
 ['ESC-2047','QA: verify transfer after timeout','Synthetic QA run to confirm the voice escalation arrives in the right environment.','ivr','normal','open',null,'qa',main],
 ['ESC-3042','Production training example','Synthetic example ticket. No live customer data is present.','chatbot','normal','open',null,'prod',main],
 ['ESC-4052','Password reset email delayed','The support workflow flagged delayed delivery of the reset message.','chatbot','high','open',null,'dev',second],
] as const;
const now=new Date();
for(const [i,[id,subject,description,source,priority,status,assigneeId,env,workspace]] of samples.entries()){
 const stamp=new Date(now.getTime()-3600000*(i+1)).toISOString();
 await db.batch([db.insert(tickets).values({id,subject,description,source,priority,status,assigneeId,env,workspace,createdAt:stamp,updatedAt:stamp,externalReference:`demo-${i+1}`}).onConflictDoNothing(),
 db.insert(events).values({id:`demo-event-${id}`,ticketId:id,actor:'Integration',body:`Escalation received via ${source==='ivr'?'IVR':'chatbot'}.`,createdAt:stamp}).onConflictDoNothing()]);
}
if(process.env.OMNI_DEMO_KEY) await db.insert(keys).values({hash:digest(process.env.OMNI_DEMO_KEY),workspace:main,env:'dev'}).onConflictDoNothing();
console.log('Demo seeded.');
