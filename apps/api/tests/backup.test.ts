import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, realpath, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { startBackupScheduler } from "../src/backup-scheduler.ts";
import { backupErrorMessage, readBackupConfig, runBackup } from "../src/backup.ts";
import { millisecondsPerDay, officeDate } from "../src/deployment-dates.ts";

const exec = promisify(execFile);
const date = (value: string) => new Date(value);
const scheduleEnv = { BACKUP_DIR: "/tmp/wdms-unused", DATABASE_URL: "postgresql://wdms:synthetic@localhost/wdms_test" };
const cli = fileURLToPath(new URL("../src/backup-cli.ts", import.meta.url));
const manual = { kind: "manual" } as const;
const integration = { skip: !process.env.DATABASE_URL && "Requires a disposable PostgreSQL database", timeout: 25_000 };
process.env.TZ = "UTC";

test("configuration uses explicit connection fields and rejects unsupported URLs without echoing credentials", () => {
  const url = "postgresql://wdms:synthetic%3A%5C%40@[::1]:55432/wdms_test";
  const config = readBackupConfig({ ...scheduleEnv, DATABASE_URL: url });
  assert.deepEqual([config.host, config.port, config.database, config.user, config.password],
    ["::1", 55432, "wdms_test", "wdms", "synthetic:\\@"]);
  for (const DATABASE_URL of [url + "?host=elsewhere", url.replace("%5C", "%0A"), "malformed synthetic credential"]) {
    assert.throws(() => readBackupConfig({ ...scheduleEnv, DATABASE_URL }), error => {
      const message = backupErrorMessage(error);
      return message.includes("DATABASE_URL") && !message.includes("synthetic");
    });
  }
  assert.throws(() => readBackupConfig({ ...scheduleEnv, BACKUP_DIR: "relative" }), /BACKUP_DIR/);
});

test("cron fires at 7:00 Manila on a UTC host and passes the Manila date", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: date("2027-01-02T22:59:00Z") });
  const days: string[] = [];
  const scheduler = startBackupScheduler(scheduleEnv, async (_, trigger) => {
    if (trigger.kind === "scheduled") days.push(trigger.day.toISOString());
    return { status: "exists" };
  });
  t.after(() => scheduler.stop());
  assert.deepEqual(days, []);
  t.mock.timers.tick(59_000);
  assert.deepEqual(days, []);
  t.mock.timers.tick(1_000);
  await Promise.resolve();
  assert.deepEqual(days, ["2027-01-03T00:00:00.000Z"]);
});

test("startup catches up for today, retries a busy slot, and cancels pending retries when stopped", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: date("2027-01-02T23:01:00Z") });
  const attempts = t.mock.fn<typeof runBackup>(async () => ({ status: "busy" }));
  const scheduler = startBackupScheduler(scheduleEnv, attempts);
  t.after(() => scheduler.stop());
  assert.deepEqual(attempts.mock.calls[0].arguments[1], { kind: "scheduled", day: date("2027-01-03") });
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(5 * 60_000);
  assert.equal(attempts.mock.callCount(), 2);
  await Promise.resolve();
  await Promise.resolve();
  await scheduler.stop();
  t.mock.timers.tick(5 * 60_000);
  assert.equal(attempts.mock.callCount(), 2);
});

test("API shutdown aborts and waits for active backup work", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: date("2027-01-02T23:01:00Z") });
  let released = false;
  const scheduler = startBackupScheduler(scheduleEnv, async (_, __, signal) => {
    assert.ok(signal);
    await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
    released = true;
    return { status: "busy" };
  });
  await scheduler.stop();
  assert.ok(released);
});

test("the manual CLI returns a nonzero exit for missing backup configuration", async () => {
  await assert.rejects(exec(process.execPath, [cli], { env: { ...scheduleEnv, BACKUP_DIR: "" } }),
    { code: 1, stderr: /Set BACKUP_DIR/ });
});

async function toolFixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "wdms-backup-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bin = join(directory, "bin");
  const backups = join(directory, "archives");
  await mkdir(bin, { mode: 0o700 });
  await mkdir(backups, { mode: 0o700 });
  const config = readBackupConfig({ DATABASE_URL: process.env.DATABASE_URL, BACKUP_DIR: backups, PATH: bin });

  async function tool(name: "pg_dump" | "pg_restore", body: string) {
    await writeFile(join(bin, name), "#!" + process.execPath + "\n" +
      'if (process.argv.includes("--version")) process.exit(0);\n' + body, { mode: 0o700 });
  }
  const dump = [
    'const { statSync, writeFileSync } = require("node:fs");',
    'if ((statSync(process.env.PGPASSFILE).mode & 0o777) !== 0o600) process.exit(1);',
    'if (process.env.DATABASE_URL || process.env.PGPASSWORD) process.exit(1);',
    'writeFileSync(process.argv.at(-1), "synthetic backup");',
  ].join("\n");
  await tool("pg_dump", dump);
  await tool("pg_restore", "process.exit(0);");
  return { config, backups, directory, tool, dump };
}

test("publishes private daily and manual archives, deduplicates restarts, and prunes only expired daily files", integration, async t => {
  const { config, backups } = await toolFixture(t);
  const today = officeDate();
  const names = (daysAgo: number) =>
    "wdms-daily-" + new Date(today.getTime() - daysAgo * millisecondsPerDay).toISOString().slice(0, 10) + ".dump";
  const staleWork = join(backups, ".wdms-backup-OLD123");
  const oldDate = new Date(Date.now() - 2 * millisecondsPerDay);
  await mkdir(staleWork, { mode: 0o700 });
  await utimes(staleWork, oldDate, oldDate);
  await writeFile(join(backups, names(30)), "expired");
  await writeFile(join(backups, names(29)), "retained");
  await writeFile(join(backups, "other.dump"), "unrelated");
  const cliEnv = { DATABASE_URL: process.env.DATABASE_URL, BACKUP_DIR: backups, PATH: config.path };
  const { stdout } = await exec(process.execPath, [cli], { env: cliEnv });
  const first = stdout.trim();
  assert.match(basename(first), /^wdms-manual-/);
  const daily = { kind: "scheduled", day: today } as const;
  const result = await runBackup(config, daily);
  assert.deepEqual(result, { status: "created", path: join(await realpath(backups), names(0)), bytes: 16 });
  assert.deepEqual(await runBackup(config, daily), { status: "exists" });
  assert.equal((await stat(join(backups, names(0)))).mode & 0o777, 0o600);
  assert.equal((await stat(first)).mode & 0o777, 0o600);
  assert.deepEqual((await readdir(backups)).sort(), [basename(first), names(0), names(29), "other.dump"].sort());
});

test("failed runs keep existing backups and never publish a partial or unreadable archive", integration, async t => {
  const { config, backups, tool } = await toolFixture(t);
  const previous = "other.dump";
  await writeFile(join(backups, previous), "original archive");
  await chmod(backups, 0o755);
  await assert.rejects(runBackup(config, manual), /mode 0700/);
  await chmod(backups, 0o700);
  await assert.rejects(runBackup({ ...config, port: 1 }, manual), /database availability/);
  await assert.rejects(runBackup({ ...config, path: join(backups, "missing") }, manual), /pg_dump is executable/);
  await tool("pg_restore", 'console.error("credential from tool output"); process.exit(1);');
  const cliEnv = { DATABASE_URL: process.env.DATABASE_URL, BACKUP_DIR: backups, PATH: config.path };
  await assert.rejects(exec(process.execPath, [cli], { env: cliEnv }), (error: { code: number; stderr: string }) => {
    assert.equal(error.code, 1);
    assert.equal(error.stderr.trim(), "pg_restore could not read the backup archive.");
    return true;
  });
  assert.deepEqual(await readdir(backups), [previous]);
});

test("manual and daily workers share a lock and cancelling a dump removes the work files", integration, async t => {
  const { config, backups, directory, tool, dump } = await toolFixture(t);
  const started = join(directory, "started");
  await tool("pg_dump", dump + "\nwriteFileSync(" + JSON.stringify(started) + ', "ready");\nsetInterval(() => {}, 1000);');
  const cancel = new AbortController();
  const active = runBackup(config, manual, cancel.signal);
  const cancelled = assert.rejects(active, { name: "AbortError" });
  // The synthetic tool writes a partial archive before signaling that it is running.
  try {
    for (let tries = 0; tries < 200; tries++) {
      if (await stat(started).then(() => true, () => false)) break;
      await delay(25);
    }
    await stat(started);
    assert.deepEqual(await runBackup(config, { kind: "scheduled", day: officeDate() }), { status: "busy" });
  } finally {
    cancel.abort();
    await cancelled;
  }
  assert.deepEqual(await readdir(backups), []);
  await tool("pg_dump", dump);
  assert.equal((await runBackup(config, { kind: "scheduled", day: officeDate() })).status, "created");
});
