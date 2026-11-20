import { serve } from "@hono/node-server";
import { connect } from "./db.ts";
import { createApp } from "./app.ts";

const db = connect();
const server = serve({ fetch: createApp(db).fetch, hostname: process.env.API_HOST ?? "127.0.0.1", port: Number(process.env.PORT ?? 3001) });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close(() => { void db.$disconnect(); }));
}
