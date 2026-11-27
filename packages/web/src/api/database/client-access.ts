import { db } from '.';

let readiness:Promise<unknown>|undefined;
export function prepareClientAccess(){
 return readiness??=db.$client.execute(`CREATE TABLE IF NOT EXISTS omni_client_keys (
  id TEXT PRIMARY KEY NOT NULL, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  workspace TEXT NOT NULL REFERENCES omni_workspaces(id), scopes TEXT NOT NULL,
  environments TEXT NOT NULL, expiresAt INTEGER NOT NULL, revokedAt INTEGER
 )`).catch(error=>{readiness=undefined;throw error;});
}
