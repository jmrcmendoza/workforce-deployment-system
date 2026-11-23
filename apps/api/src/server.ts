import { serve } from "@hono/node-server";
import { connect } from "./db.ts";
import { createApp } from "./app.ts";
import { startReminderScheduler } from "./expiration.ts";
import { initializeRoleTemplates } from "./roles.ts";
import { startBackupScheduler } from "./backup-scheduler.ts";

const db = connect();
await initializeRoleTemplates(db);
const reminders = startReminderScheduler(db);
const app = createApp(db, undefined, { performanceTiming: process.env.PERFORMANCE_TIMING === "1" });
const server = serve({ fetch: app.fetch, hostname: process.env.API_HOST ?? "127.0.0.1", port: Number(process.env.PORT ?? 3001) });
const backups = startBackupScheduler();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    void Promise.all([closed, reminders.stop(), backups.stop()]).then(() => db.$disconnect()).catch(console.error);
  });
}
