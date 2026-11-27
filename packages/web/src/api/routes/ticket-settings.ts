import {asc,eq} from 'drizzle-orm';
import {ORPCError} from '@orpc/server';
import {z} from 'zod';
import {db} from '../database';
import {ticketFields,ticketLabels} from '../database/schema';
import {admin,authed,requireWorkspace} from '../middleware/session';

const workspaceInput=z.object({workspace:z.string().min(1).max(100)});
const label=z.string().trim().min(1).max(80);
const reserved=new Set(['subject','description','priority','contact','source','external_reference','custom_fields','constructor','prototype','id','status','assignee','workspace','environment']);
const key=z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const definition=workspaceInput.extend({
  key:key.refine(value=>!reserved.has(value),'This field key is reserved.'),
  label,type:z.enum(['text','number','date','dropdown']),
  options:z.array(z.string().trim().min(1).max(100)).max(30).default([]),
}).refine(d=>d.type==='dropdown'?d.options.length>=2&&new Set(d.options.map(x=>x.toLowerCase())).size===d.options.length:d.options.length===0,
  'Dropdowns need 2–30 unique choices; other types do not accept choices.');
export const customValues=z.record(key,z.union([z.string().max(2000),z.number().finite()]))
  .refine(values=>Object.keys(values).length<=50,'Supply at most 50 custom fields.');
export const defaultTicketLabels={subject:'Subject',description:'Issue description'};

async function definitions(workspace:string){
  return db.select({key:ticketFields.key,label:ticketFields.label,type:ticketFields.type,options:ticketFields.options})
    .from(ticketFields).where(eq(ticketFields.workspace,workspace)).orderBy(asc(ticketFields.createdAt),asc(ticketFields.key));
}

export async function customFieldError(workspace:string,values?:z.infer<typeof customValues>){
  if(!values||!Object.keys(values).length) return;
  const known=new Map((await definitions(workspace)).map(d=>[d.key,d]));
  for(const [key,value] of Object.entries(values)){
    const d=known.get(key);
    if(!d)return `Unknown custom field: ${key}.`;
    switch(d.type){
      case 'text': if(typeof value!=='string'||!value.trim())return `${d.label} must be non-empty text.`;break;
      case 'number': if(typeof value!=='number')return `${d.label} must be a number.`;break;
      case 'date': if(!z.iso.date().safeParse(value).success)return `${d.label} must be a valid date (YYYY-MM-DD).`;break;
      case 'dropdown': if(typeof value!=='string'||!d.options?.includes(value))return `${d.label} must match one of the configured choices.`;break;
    }
  }
}

export const ticketSettings={
  get:authed.input(workspaceInput).handler(async({input,context})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    const [[labels],custom]=await Promise.all([
      db.select({subject:ticketLabels.subject,description:ticketLabels.description}).from(ticketLabels).where(eq(ticketLabels.workspace,input.workspace)).limit(1),
      definitions(input.workspace),
    ]);
    return {labels:labels??defaultTicketLabels,custom};
  }),
  setLabels:admin.input(workspaceInput.extend({subject:label,description:label})).handler(async({input,context})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    const {workspace,subject,description}=input;
    if(subject.toLowerCase()===description.toLowerCase())throw new ORPCError('BAD_REQUEST',{message:'Use different labels for the two fields.'});
    await db.insert(ticketLabels).values({workspace,subject,description}).onConflictDoUpdate({target:ticketLabels.workspace,set:{subject,description}});
    return {subject,description};
  }),
  add:admin.input(definition).handler(async({input,context})=>{
    await requireWorkspace(context.actor.id,input.workspace);
    if(await db.$count(ticketFields,eq(ticketFields.workspace,input.workspace))>=50)throw new ORPCError('BAD_REQUEST',{message:'This workspace already has 50 custom fields.'});
    const [added]=await db.insert(ticketFields).values({...input,createdAt:new Date().toISOString()})
      .onConflictDoNothing({target:[ticketFields.workspace,ticketFields.key]}).returning({key:ticketFields.key});
    if(!added)throw new ORPCError('CONFLICT',{message:'A custom field already uses this key.'});
    return added;
  }),
};
