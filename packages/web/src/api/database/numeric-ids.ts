import { z } from 'zod';
import { db } from '.';

const ticketStart=1000, contactStart=10_000_000, contactEnd=99_999_999;
export const ticketNumber=z.number().int().min(ticketStart).max(Number.MAX_SAFE_INTEGER);
export const contactNumber=z.number().int().min(contactStart).max(contactEnd);

const sequences=[
 {table:'omni_tickets',name:'ticket',start:ticketStart,max:Number.MAX_SAFE_INTEGER},
 {table:'omni_customer_contacts',name:'contact',start:contactStart,max:contactEnd},
] as const;

async function migration(){
 const client=db.$client;
 const state=await client.batch(sequences.flatMap(({table,name})=>[
  `PRAGMA table_info(${table})`,
  `SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='omni_${name}_public_id_insert'`,
 ]),'read');
 const statements:string[]=[];
 for(const [i,{table,name,start,max}] of sequences.entries()){
  const columns=state[i*2].rows;
  if(!columns.length)throw new Error(`Missing OmniC360 table: ${table}. Initialize the base database before starting the app.`);
  const hasColumn=columns.some(col=>col.name==='public_id');
  if(hasColumn&&state[i*2+1].rows.length)continue;
  if(!hasColumn)statements.push(`ALTER TABLE ${table} ADD COLUMN public_id INTEGER CONSTRAINT omni_${name}_public_id_range CHECK (public_id BETWEEN ${start} AND ${max})`);
  statements.push(
   `CREATE TABLE IF NOT EXISTS omni_public_id_sequences (name TEXT PRIMARY KEY NOT NULL, last INTEGER NOT NULL)`,
   `CREATE UNIQUE INDEX IF NOT EXISTS omni_${name}_public_id ON ${table}(public_id)`,
   `INSERT OR IGNORE INTO omni_public_id_sequences(name,last) VALUES ('${name}',${start-1})`,
   `WITH numbered AS MATERIALIZED (
      SELECT id, ROW_NUMBER() OVER (ORDER BY createdAt, id) +
        MAX((SELECT last FROM omni_public_id_sequences WHERE name='${name}'), COALESCE((SELECT MAX(public_id) FROM ${table}),${start-1})) AS number
      FROM ${table} WHERE public_id IS NULL
    ) UPDATE ${table} SET public_id=(SELECT number FROM numbered WHERE numbered.id=${table}.id) WHERE public_id IS NULL`,
   `UPDATE omni_public_id_sequences SET last=MAX(last,COALESCE((SELECT MAX(public_id) FROM ${table}),${start-1})) WHERE name='${name}'`,
   `CREATE TRIGGER IF NOT EXISTS omni_${name}_public_id_insert AFTER INSERT ON ${table} WHEN NEW.public_id IS NULL BEGIN
      UPDATE omni_public_id_sequences SET last=last+1 WHERE name='${name}';
      UPDATE ${table} SET public_id=(SELECT last FROM omni_public_id_sequences WHERE name='${name}') WHERE id=NEW.id;
    END`,
  );
 }
 if(statements.length)await client.batch(statements,'write');
}

let readiness:Promise<void>|undefined;
export function prepareNumericIds(){
 // If two instances start during the rollout, the second may see pre-migration metadata.
 return readiness??=(migration().catch(error=>{
  if(!/duplicate column name/i.test(String(error)))throw error;
  return migration();
 }).catch(error=>{readiness=undefined;throw error;}));
}

export function publicId(value:number|null):number{
 if(value===null)throw new Error('Public ID not allocated');
 return value;
}
