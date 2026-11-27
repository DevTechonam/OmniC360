import {and,eq} from 'drizzle-orm';
import {db} from './src/api/database';
import {customerContacts,tickets,events} from './src/api/database/schema';
if(process.env.NODE_ENV!=='development'||process.env.OMNI_SEED_TRANSCRIPT!=='yes')throw new Error('Preview seed only.');
const workspace='northstar-demo',env='prod',id='ESC-DEMO-CHAT01',customerContactId='6eabc427-ca04-48bb-92d2-000000000001';
const [contact]=await db.select({name:customerContacts.name}).from(customerContacts).where(and(eq(customerContacts.workspace,workspace),eq(customerContacts.id,customerContactId)));
if(contact?.name!=='Avery Brooks')throw new Error('Expected fictional Northstar contact.');
const subject='Chat transcript demo: Duplicate renewal charge';
const previousDescription=`Summary
Avery Brooks reports two $49 charges after renewing their subscription. The chatbot handed the conversation to a support agent, who opened this ticket for Billing to review. No refund has been promised.

Conversation transcript · chat-demo-48291 · UTC
14:02 · Customer: I renewed my plan yesterday and I see two $49 charges. Can you check if I paid twice?
14:03 · Chatbot: I’ll connect you with a support agent. Please don’t share your full card number here.
14:04 · Agent: Are both charges posted, or is one still pending?
14:05 · Customer: Both show as posted in my banking app.
14:06 · Agent: I’ll open a ticket for Billing to compare the payments against your renewal invoice. We’ll follow up once we’ve checked.

Next step
Billing: Confirm whether both payments settled for the same invoice. If there’s a duplicate, follow the refund process and update the customer.

Fictional example. No real customer or payment data.`;
const description=previousDescription.replace(/\n\nConversation transcript[^]*?(?=\n\nNext step)/,'');
const transcript={conversationId:'chat-demo-48291',messages:[
 {sender:'customer' as const,sentAt:'2026-11-27T14:02:00Z',text:"I renewed my plan yesterday and I see two $49 charges. Can you check if I paid twice?"},
 {sender:'bot' as const,sentAt:'2026-11-27T14:03:00Z',text:"I’ll connect you with a support agent. Please don’t share your full card number here."},
 {sender:'agent' as const,sentAt:'2026-11-27T14:04:00Z',text:"Are both charges posted, or is one still pending?"},
 {sender:'customer' as const,sentAt:'2026-11-27T14:05:00Z',text:"Both show as posted in my banking app."},
 {sender:'agent' as const,sentAt:'2026-11-27T14:06:00Z',text:"I’ll open a ticket for Billing to compare the payments against your renewal invoice. We’ll follow up once we’ve checked."},
]};
const now=new Date().toISOString();
await db.batch([
 db.insert(tickets).values({id,workspace,env,subject,description,transcript,priority:'normal',source:'chatbot',status:'open',customerContactId,externalReference:'chat-demo-48291',createdAt:now,updatedAt:now}).onConflictDoNothing(),
 db.insert(events).values({id:`demo-event-${id}`,ticketId:id,actor:'Preview seed',body:'Added a fictional chatbot handoff with a transcript in the transcript panel.',createdAt:now}).onConflictDoNothing(),
]);
await db.update(tickets).set({description,transcript}).where(and(eq(tickets.id,id),eq(tickets.workspace,workspace),eq(tickets.env,env),eq(tickets.description,previousDescription)));
const [saved]=await db.select().from(tickets).where(eq(tickets.id,id));
if(saved?.env!==env||saved.workspace!==workspace||saved.description!==description||saved.source!=='chatbot'||saved.transcript?.messages.length!==5)throw new Error('Unexpected ticket record.');
console.log(saved.id,saved.subject,saved.env,contact.name);
