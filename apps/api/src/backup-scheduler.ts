import { basename } from "node:path";
import cron from "node-cron";
import { backupErrorMessage, readBackupConfig, runBackup } from "./backup.ts";
import { officeDate, officeTimeZone } from "./deployment-dates.ts";

const backupHour = 7;
const expression = "0 " + backupHour + " * * *";
const officeHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: officeTimeZone, hour: "numeric", hourCycle: "h23",
});
const retryInterval = 5 * 60_000;
const retryWindow = 60 * 60_000;

export function startBackupScheduler(env: NodeJS.ProcessEnv = process.env, run = runBackup) {
  if (!env.BACKUP_DIR) return { stop() {} };

  try {
    const config = readBackupConfig(env);
    const shutdown = new AbortController();
    let running: Promise<void> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;

    async function runSlot(day: Date, deadline: number) {
      const label = "[backup] Scheduled " + day.toISOString().slice(0, 10);
      const started = performance.now();
      try {
        const result = await run(config, { kind: "scheduled", day }, shutdown.signal);
        const duration = Math.round(performance.now() - started) + " ms";
        if (result.status === "created") {
          console.info(label + " completed in " + duration + ": " + basename(result.path) + " (" + result.bytes + " bytes).");
        } else if (result.status === "exists") {
          console.info(label + " already completed (" + duration + ").");
        } else if (!shutdown.signal.aborted) {
          const nextRetry = new Date(Date.now() + retryInterval);
          if (nextRetry.getTime() > deadline || officeDate(nextRetry).getTime() !== day.getTime()) {
            console.warn(label + " missed because another backup was running.");
            return;
          }
          console.info(label + " waiting for another backup. Retrying in five minutes.");
          retry = setTimeout(() => {
            retry = undefined;
            attempt(day, deadline);
          }, retryInterval);
        }
      } catch (error) {
        const status = shutdown.signal.aborted ? "cancelled" : "failed";
        console.warn(label + " " + status + " after " + Math.round(performance.now() - started) + " ms. " + backupErrorMessage(error));
      }
    }

    function attempt(day: Date, deadline: number) {
      if (shutdown.signal.aborted || running || retry) return;
      if (day.getTime() !== officeDate().getTime() || Date.now() > deadline) {
        console.warn("[backup] Scheduled " + day.toISOString().slice(0, 10) + " missed its retry window.");
        return;
      }
      running = runSlot(day, deadline).finally(() => { running = undefined; });
      return running;
    }

    const task = cron.schedule(expression, ({ date }) => attempt(officeDate(date), Date.now() + retryWindow), {
      name: "wdms-database-backup", timezone: officeTimeZone, missedExecutionTolerance: 60_000,
    });
    task.on("execution:missed", ({ date }) => {
      console.warn("[backup] Scheduled " + officeDate(date).toISOString().slice(0, 10) + " missed the cron trigger.");
    });
    console.info("[backup] Daily schedule started at 07:00 Asia/Manila.");
    const now = new Date();
    if (Number(officeHour.format(now)) >= backupHour) attempt(officeDate(now), now.getTime() + retryWindow);

    return {
      async stop() {
        shutdown.abort();
        clearTimeout(retry);
        await task.destroy();
        await running;
      },
    };
  } catch (error) {
    console.warn("[backup] Schedule could not start. " + backupErrorMessage(error));
    return { stop() {} };
  }
}
