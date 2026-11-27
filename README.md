# OmniC360

The portal frontend and backend live together in this Bun and Turborepo workspace.

The root package commands are the external contract:

- `bun run dev` starts the web app.
- `bun run dev:desktop` and `bun run dev:mobile` start platform clients.
- `bun run build` builds every package.
- `bun run start` starts or restarts the production server.
- `bun run stop` stops the production server.
- `bun run lint` and `bun run typecheck` validate the project.
- The `db:generate`, `db:migrate`, and `db:push` commands manage the database.

Deployment tools depend on these command names. Their implementations may change, but the names must remain stable.

The web package owns the API, database, and shared web interface. The mobile package is an Expo client. The desktop package is an Electron shell around the web app. Services use the fixed ports defined in `__ports.cjs`, and the web health endpoint is `/api/health`.

Secrets belong in the root `.env` file. Browser values must use the `VITE_` prefix. Commands prefixed with `internal:` are for template maintenance.

## OmniC360 preview

The portal uses a username and password, with role checks on the server. Admins land on a dashboard showing current ticket totals and a breakdown by status. Ticket Management is the operational queue for searching, filtering, creating, and updating tickets. Both views share an environment selector that defaults to Prod when available. Admins can open **Role Management** to invite Agent, Developer, and Tester accounts by email and grant access to their workspaces. Roles default to Prod, Dev, and QA respectively. Admins can override environment access per workspace member, including granting no environments. Ticket operations and assignment are enforced server-side. Under **Settings → Environments**, admins can create, rename, disable, and re-enable environments. Stable keys are not changed by renaming. Disabled environments remain visible to admins as read-only.

For a disposable preview database only, run `db:push` from `packages/web`, then run `OMNI_SEED_DEMO=yes OMNI_DEMO_PASSWORD=... bun scripts/seed-demo.ts` from the project root. Supply a unique password of at least 16 characters via environment; the script creates `admin` and `agent` with that password. An optional `OMNI_DEMO_KEY` creates a Dev intake key. Do not reuse the demo database or accounts for a production deployment. Initialize a clean database and provision named accounts and scoped integration keys first. Add ingress rate limits ahead of production sign-in and intake.

### Custom Actions

Admins can open **Custom Actions** to change the displayed Subject and Issue description labels and add optional text, number, date, or dropdown fields. The configuration is scoped to the selected customer workspace and shared across all its environments. Only workspace admins can change it. Agents use the configured form when creating tickets and can see saved values in ticket details. The API keys `subject` and `description` remain required regardless of their display labels.

### Customer management

Admins can add contacts in **Customer Management** and use the per-row **Actions** dropdown to view, edit, or delete them. Deletion requires confirmation and keeps linked tickets as Unlinked. The system-generated unverified contact is view-only. The contact form collects first and last name, primary and secondary email and phone, and a notification preference of Email or SMS. Secondary channels are optional; the selected preference requires the matching primary channel. Preferences are stored only and do not send notifications. Contacts belong to a customer workspace and are not staff accounts: they cannot sign in or create tickets. The directory shows ticket counts for the selected environment. Select a count to open Ticket Management filtered to that contact. Staff must pick a known same-workspace contact to create a ticket. The detail drawer displays the contact separately from the assignee and lets staff correct a missing or unverified link. Older tickets with no link remain **Unlinked** until corrected.

Authorized chatbot and IVR intake can send `customer_contact_id` (an eight-digit JSON integer) or an email in `contact`. Lookup is limited to the integration key’s workspace. If no known contact is found, intake links the ticket to that workspace’s **Unverified contact** record. Integrations that omit the optional ID can continue to send an email in `contact`. UUIDs and number strings in `customer_contact_id` return `422`.

The preview’s Northstar Support → Prod has six fictional contacts and twelve linked tickets. On a disposable demo database with the existing workspace seeded, recreate these examples with `OMNI_SEED_PREVIEW_CONTACTS=yes bun scripts/seed-prod-contacts.ts`.

### Service management

Open **Service management** as an admin. All settings, reports, and revisions are scoped to the selected customer and environment. Disabled environments are review-only.

- SLA clocks use 24/7 time or configured UTC workdays and hours. Enabling or editing the SLA affects new tickets only. Use **Record first response** in the ticket drawer after contacting the customer; it does not send a reply. First resolution is recorded on transition to Resolved or Closed and is not reset by reopening.
- Escalation rules match outstanding breaches in the report’s review list when the ticket’s SLA enables rule matching. Rules surface a team label, not an automatic ticket assignment. Reports refresh while open; the preview has no background notification worker. Email and SMS settings are stored only.
- SLA/SLO percentages use the selected received-ticket cohort and omit pending outcomes. Error budget counts whole allowed misses against assessed resolution outcomes. MTTR and the resolution trend use recorded first-resolution milestones, not guessed dates for legacy tickets. The audit tab preserves service configuration revisions and their authors.

### Chatbot and IVR intake

`POST /api/v1/tickets` requires `Authorization: Bearer <integration-key>`, `X-Environment: <environment-key>`, and `Idempotency-Key: <stable-event-id>`. JSON fields: `source` (`chatbot` or `ivr`), `subject`, `description`, optional `priority`, `contact`, `customer_contact_id`, `external_reference`, and `custom_fields`. Omit unanswered custom fields. Supply configured field keys as object properties, with strings for text, dates (`YYYY-MM-DD`), and dropdown choices (exact match), or JSON numbers for number fields. Unknown or invalid custom values on new requests return `422`. The key resolves the customer workspace and must match the requested environment. New environments can receive API tickets once an environment-scoped integration key has been provisioned. Disabled environments reject new submissions with `403` but still return existing receipts for identical retries. A successful request returns `201`; an identical retry returns `200` with the original receipt, and reuse of the retry key for a different payload returns `409`.

#### Numeric ID cutover

The first API request after release backfills existing tickets and customer contacts in a database transaction. It assigns one global sequence per record type: tickets start at `1000` and contacts at `10000000`. Existing relationships, transcript data, and history are kept. No staff account IDs change. The ID columns in Ticket Management and Customer Management are searchable. Preserve a database backup before rollout and check `/api/health` to verify the schema is ready.

Update integrations at rollout: `customer_contact_id` must be a JSON integer such as `10000000`, not a UUID or a string. Ticket creation and retry receipts now return numeric `id`, e.g. `{"id":1000,"environment":"prod","created_at":"2026-11-27T14:02:00.000Z"}`. For existing contacts, copy the new ID from Customer Management. Legacy ticket references are no longer accepted in ID fields. Retrying a legacy request that carried a UUID requires replacing it with that contact’s new numeric ID; the same idempotency key is preserved.

Import `/docs/omnic360-openapi.json` into Swagger Editor or Postman for the public intake contract.

New staff invitations stay **Pending** until the invitee uses a one-time, 24-hour verification link and sets a password. Preview link generation requires `NODE_ENV=development` and `OMNI_PREVIEW_INVITES=yes`; it does not send mail and is disabled in production. Existing staff remain Active and can continue signing in with their usernames.

### Client REST API (staff and tickets)

Import `/docs/omnic360-client-openapi.json` into Swagger Editor or Postman. The spec is generated from the runtime oRPC validators (`bun run --cwd packages/web client:openapi`). After importing a downloaded copy, set the server base URL to `https://<portal-origin>/api/v2`. Clients call this API from their server, not from browser code with an embedded API key. The v1 chatbot/IVR endpoint and its keys are unchanged.

| Method and path (under `/api/v2`) | Key permission |
| --- | --- |
| `GET /staff` | `staff:read` |
| `POST /staff` | `staff:invite` |
| `PATCH /staff/{userId}` | `staff:update` |
| `DELETE /staff/{userId}` | `staff:deactivate` |
| `GET /environments/{environment}/tickets` | `tickets:read` |
| `POST /environments/{environment}/tickets` | `tickets:create` |
| `GET /environments/{environment}/tickets/{ticketId}` | `tickets:read` |
| `PATCH /environments/{environment}/tickets/{ticketId}` | `tickets:update` |
| `GET /environments/{environment}/tickets/{ticketId}/transcript` | `transcripts:read` |

Server operators provision named, expiring keys against a workspace using the **intended database**. Key creation prints the bearer token once; only its hash is stored. Transfer the token securely, store it in the client's secrets manager, and rotate it by issuing a replacement, switching the client, and revoking the old key. Pass `-` for a staff-only key. Staff permissions operate at workspace level; ticket and transcript permissions additionally require explicit environment grants. Keep the permissions separate when clients don't need all capabilities.

```sh
bun run --cwd packages/web client:keys create <workspace-id> client-ticket-sync tickets:create,tickets:read,tickets:update prod 90
bun run --cwd packages/web client:keys create <workspace-id> client-staff-sync staff:read,staff:invite,staff:update,staff:deactivate - 90
bun run --cwd packages/web client:keys list <workspace-id>
bun run --cwd packages/web client:keys revoke <workspace-id> <key-id>
```

- Send `Authorization: Bearer <client-key>` and JSON for writes. Keys never choose a workspace from the payload. The API excludes administrators from the staff roster and cannot modify their accounts. Accounts shared across workspaces cannot be globally re-roled or deactivated by integration keys. A portal administrator can manage their workspace access in the console. Inactive accounts cannot sign in and their sessions are revoked; ticket history is retained.
- On invite, resolve `setupPath` against the portal origin and deliver it privately to the intended recipient. The path contains a single-use secret valid for 24 hours. No email is sent. Never put setup paths or bearer tokens in logs. When the recipient sets their password in the portal, status changes from `pending` to `active`. `environmentAccess: null` uses the role's default (`agent → prod`, `developer → dev`, `tester → qa`); `[]` grants no environments.
- To create a ticket, send `Idempotency-Key` with a stable, integration-prefixed event ID and include a workspace-owned numeric `customerContactId`. A replay with the same key and payload returns the same receipt (`201`, `replayed: true`); different content returns `409`. Patches accept `assigneeId: null` to unassign. Disabled environments allow read access only. Listing uses `limit`, `offset`, and `nextOffset` (`null` ends pagination); page ordering is live, not a snapshot. Transcript content is only returned by the dedicated endpoint with the separate permission. It isn't included in the ordinary ticket detail response.
- Before production onboarding, apply the client-key table migration (or allow the application to initialize `omni_client_keys`), configure ingress limits for `/api/v2` and sign-in, and route Swagger requests to the correct portal origin. Deployed versions predating this interface will not serve `/api/v2` until updated.
