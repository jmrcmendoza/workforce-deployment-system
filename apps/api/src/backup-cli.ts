import { backupErrorMessage, readBackupConfig, runBackup } from "./backup.ts";

const shutdown = new AbortController();
const cancel = () => shutdown.abort();
process.once("SIGINT", cancel);
process.once("SIGTERM", cancel);

try {
  const result = await runBackup(readBackupConfig(), { kind: "manual" }, shutdown.signal);
  if (result.status === "created") console.info(result.path);
  else {
    console.error("Another database backup is running. Try again after it completes.");
    process.exitCode = 1;
  }
} catch (error) {
  console.error(backupErrorMessage(error));
  process.exitCode = 1;
} finally {
  process.removeListener("SIGINT", cancel);
  process.removeListener("SIGTERM", cancel);
}
