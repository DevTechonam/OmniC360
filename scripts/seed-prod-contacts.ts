import { db } from '../packages/web/src/api/database';
import { customerContacts, events, ticketMilestones, tickets } from '../packages/web/src/api/database/schema';
if(process.env.NODE_ENV==='production'||process.env.OMNI_SEED_PREVIEW_CONTACTS!=='yes')throw new Error('Preview seed is opt-in and disabled in production.');
const workspace='northstar-demo',env='prod';
const seedId=(i:number)=>`6eabc427-ca04-48bb-92d2-00000000000${i+1}`;
const names=['Avery Brooks','Maya Patel','Jordan Rivera','Samira Okafor','Noah Kim','Isabel Costa'];
const topics=[
 ['Duplicate renewal charge on invoice','Unable to download the latest receipt'],
 ['Shipment tracking has not updated','Delivery address correction for pending order'],
 ['Callback requested about plan change','Confirmation email for upgraded plan missing'],
 ['Business account locked after password reset','Two-factor recovery completed'],
 ['Returned item refund status requested','Return label provided after chatbot handoff'],
 ['Weekend service outage follow-up','Monthly statement formatting question'],
];
const statuses=['open','in_progress','resolved','closed','open','resolved','in_progress','closed','open','closed','in_progress','resolved'] as const;
const sources=['chatbot','ivr','manual'] as const;
const priorities=['normal','high','low','normal','urgent','normal'] as const;
const now=Date.now(), hour=3_600_000;
await db.insert(customerContacts).values(names.map((name,i)=>({id:seedId(i),workspace,name,email:`${name.toLowerCase().replace(' ','.')}@example.com`,createdAt:new Date(now-30*24*hour).toISOString()}))).onConflictDoNothing();
for(const [i,subject] of topics.flat().entries()){
 const id=`ESC-DEMO-P${String(i+1).padStart(2,'0')}`,status=statuses[i],source=sources[i%3],priority=priorities[i%6];
 const createdAt=new Date(now-(i+1)*13*hour).toISOString();
 const terminal=status==='closed'||status==='resolved';
 const updatedAt=terminal?new Date(Date.parse(createdAt)+(i+2)*hour).toISOString():createdAt;
 const customerContactId=seedId(Math.floor(i/2));
 await db.batch([
  db.insert(tickets).values({id,workspace,env,subject,description:`Fictional Prod preview example for ${names[Math.floor(i/2)]}. No real customer data.`,source,priority,status,customerContactId,createdAt,updatedAt}).onConflictDoNothing(),
  db.insert(events).values({id:`demo-event-${id}`,ticketId:id,actor:'Preview seed',body:`Created a fictional ticket linked to ${names[Math.floor(i/2)]}.`,createdAt}).onConflictDoNothing(),
  ...(terminal?[db.insert(ticketMilestones).values({ticketId:id,kind:'resolution' as const,createdAt:updatedAt,actor:'Preview seed'}).onConflictDoNothing()]:[]),
 ]);
}
console.log('Seeded six fictional contacts and twelve linked preview Prod tickets.');
