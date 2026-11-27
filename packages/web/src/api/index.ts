import { Hono } from "hono";
import { prepareNumericIds } from "./database/numeric-ids";
import type { RouterClient } from "@orpc/server";
import { createApp } from "./__core/app";
import { ping } from "./routes/ping";
import { accounts } from "./routes/accounts";
import { queue } from "./routes/tickets";
import { ticketSettings } from "./routes/ticket-settings";
import { environments } from "./routes/environments";
import { customers } from "./routes/customers";
import { service } from "./routes/service";
import { clientApi } from "./routes/client-api";
import { intake } from "./routes/intake";

// API features are oRPC procedures, one file per feature in ./routes/,
// composed into this router — typed end-to-end via the clients
// (web: src/web/lib/api.ts, mobile: lib/api.ts).
// Keep each routes/ file under 500 lines (`bun run lint` enforces this);
// split into more feature files as they grow.
// Patterns and examples: skills/app/references/api.md
export const router = {
  ping,
  accounts,
  queue,
  environments,
  ticketSettings,
  service,
  customers,
};

export type AppRouter = typeof router;
/** Typed client for the router — used by the web and mobile api clients. */
export type AppRouterClient = RouterClient<AppRouter>;

const app = new Hono();
app.use("/api/*", async (_context, next) => { await prepareNumericIds(); await next(); });
app.route("/", clientApi);
app.route("/", createApp(router));
app.post("/api/v1/tickets", intake);
// Rare plain-HTTP endpoints (webhooks, streaming, the Better Auth handler)
// register here with full paths, e.g. app.post("/api/webhooks/example", ...)

export default app;
