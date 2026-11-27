import { sql } from 'drizzle-orm';
import { check, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
export const users = sqliteTable('omni_users', {
  id: text().primaryKey(), username: text().notNull().unique(), name: text().notNull(), passwordHash: text().notNull(),
  role: text({enum:['admin','agent','developer','tester']}).notNull(),
  email: text(), status: text({enum:['pending','active','inactive']}).notNull().default('active'),
  verificationHash: text(), verificationExpires: integer(), verifiedAt: text(),
}, t=>[uniqueIndex('omni_user_email').on(t.email),uniqueIndex('omni_user_verification').on(t.verificationHash)]);
export const workspaces = sqliteTable('omni_workspaces', {id: text().primaryKey(), name: text().notNull()});
export const memberships = sqliteTable('omni_memberships', {
  userId: text().notNull().references(()=>users.id), workspace: text().notNull().references(()=>workspaces.id),
  environmentAccess: text({mode:'json'}).$type<string[]>(),
}, t=>[uniqueIndex('omni_member_scope').on(t.userId,t.workspace)]);
export const sessions = sqliteTable('omni_sessions', {
  hash: text().primaryKey(), userId: text().notNull().references(()=>users.id), expires: integer().notNull(),
});
export const keys = sqliteTable('omni_keys', {
  hash: text().primaryKey(), workspace: text().notNull().references(()=>workspaces.id), env: text().notNull(),
});
export const clientKeys = sqliteTable('omni_client_keys', {
  id: text().primaryKey().notNull(), hash: text().notNull().unique(), name: text().notNull(),
  workspace: text().notNull().references(()=>workspaces.id), scopes: text({mode:'json'}).$type<string[]>().notNull(),
  environments: text({mode:'json'}).$type<string[]>().notNull(), expiresAt: integer().notNull(), revokedAt: integer(),
});
// Allocation stays in SQLite so concurrent writes cannot pick the same public ID.
export const publicIdSequences = sqliteTable('omni_public_id_sequences', {
  name: text().primaryKey().notNull(), last: integer().notNull(),
});
export const customerContacts = sqliteTable('omni_customer_contacts', {
  id: text().primaryKey(), publicId: integer('public_id'), workspace: text().notNull().references(()=>workspaces.id), name: text().notNull(),
  firstName: text(), lastName: text(), email: text(), primaryPhone: text(), secondaryEmail: text(), secondaryPhone: text(),
  notificationPreference: text({enum:['sms','email']}), unverified: integer({mode:'boolean'}).notNull().default(false), createdAt: text().notNull(),
}, t=>[uniqueIndex('omni_contact_public_id').on(t.publicId),check('omni_contact_public_id_range',sql`${t.publicId} BETWEEN 10000000 AND 99999999`),uniqueIndex('omni_contact_email').on(t.workspace,t.email)]);
export type ConversationTranscript={conversationId:string;messages:{sender:'customer'|'bot'|'agent';sentAt:string;text:string}[]};
export const tickets = sqliteTable('omni_tickets', {
  id: text().primaryKey(), publicId: integer('public_id'), workspace: text().notNull().references(()=>workspaces.id), env: text().notNull(),
  subject: text().notNull(), description: text().notNull(), priority: text({enum:['low','normal','high','urgent']}).notNull(),
  source: text({enum:['chatbot','ivr','manual']}).notNull(), status: text({enum:['open','in_progress','resolved','closed']}).notNull().default('open'),
  customFields: text({mode:'json'}).$type<Record<string,string|number>>(),
  transcript: text({mode:'json'}).$type<ConversationTranscript>(),
  customerContactId: text().references(()=>customerContacts.id),
  contact: text(), externalReference: text(), assigneeId: text().references(()=>users.id),
  createdAt: text().notNull(), updatedAt: text().notNull(), retry: text(), payloadHash: text(),
}, t=>[uniqueIndex('omni_ticket_public_id').on(t.publicId),check('omni_ticket_public_id_range',sql`${t.publicId} BETWEEN 1000 AND 9007199254740991`),uniqueIndex('omni_intake_retry').on(t.workspace,t.env,t.retry)]);
export const events = sqliteTable('omni_events', {
  id: text().primaryKey(), ticketId: text().notNull().references(()=>tickets.id), actor: text().notNull(), body: text().notNull(), createdAt: text().notNull(),
});
export const ticketLabels = sqliteTable('omni_ticket_labels', {
  workspace: text().primaryKey().references(()=>workspaces.id), subject: text().notNull(), description: text().notNull(),
});
export const ticketFields = sqliteTable('omni_ticket_fields', {
  workspace: text().notNull().references(()=>workspaces.id), key: text().notNull(), label: text().notNull(),
  type: text({enum:['text','number','date','dropdown']}).notNull(), options: text({mode:'json'}).$type<string[]>(),
  createdAt: text().notNull(),
}, t=>[primaryKey({columns:[t.workspace,t.key]})]);
export const workspaceEnvironments = sqliteTable('omni_workspace_environments', {
  workspace: text().notNull().references(()=>workspaces.id), key: text().notNull(), name: text().notNull(),
  enabled: integer({mode:'boolean'}).notNull().default(true),
},t=>[primaryKey({columns:[t.workspace,t.key]})]);

// Append-only revisions double as scoped configuration history.
export const serviceRevisions = sqliteTable('omni_service_revisions', {
  id: integer().primaryKey({autoIncrement:true}), workspace: text().notNull().references(()=>workspaces.id), env: text().notNull(),
  section: text({enum:['sla','slo','rules','notifications']}).notNull(), config: text({mode:'json'}).$type<unknown>().notNull(),
  actor: text().notNull(), createdAt: text().notNull(),
},t=>[uniqueIndex('omni_service_scope_revision').on(t.workspace,t.env,t.id)]);
export const ticketMilestones = sqliteTable('omni_ticket_milestones', {
  ticketId: text().notNull().references(()=>tickets.id), kind: text({enum:['response','resolution']}).notNull(),
  createdAt: text().notNull(), actor: text().notNull(),
},t=>[primaryKey({columns:[t.ticketId,t.kind]})]);
