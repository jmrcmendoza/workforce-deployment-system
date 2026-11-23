import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, link, lstat, mkdtemp, open, readdir, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { millisecondsPerDay, officeDate } from "./deployment-dates.ts";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const workPrefix = ".wdms-backup-";
const dailyArchive = /^wdms-daily-(\d{4}-\d{2}-\d{2})\.dump$/;
const workName = /^\.wdms-backup-[A-Za-z0-9]{6}$/;
const connectionTimeout = 10_000;
const backupLock = [150177644, 5];

class BackupError extends Error {}

export type BackupTrigger = { kind: "manual" } | { kind: "scheduled"; day: Date };
export type BackupResult =
  | { status: "created"; path: string; bytes: number }
  | { status: "busy" | "exists" };

export function backupErrorMessage(error: unknown) {
  if (error instanceof BackupError) return error.message;
  if (error instanceof DOMException && error.name === "TimeoutError") return "The backup exceeded its 30-minute time limit.";
  if (error instanceof DOMException && error.name === "AbortError") return "The backup was cancelled.";
  return "Could not access the backup files. Check BACKUP_DIR permissions and free space.";
}

export function readBackupConfig(env: NodeJS.ProcessEnv = process.env) {
  const directory = env.BACKUP_DIR;
  if (!directory || !isAbsolute(directory)) throw new BackupError("Set BACKUP_DIR to an absolute path to a private backup directory.");

  try {
    const url = new URL(env.DATABASE_URL ?? "");
    const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
    const port = Number(url.port || 5432);
    const database = decodeURIComponent(url.pathname.slice(1));
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);

    if (
      !["postgres:", "postgresql:"].includes(url.protocol) || url.search || url.hash ||
      !(isIP(host) || /^[a-z0-9._-]+$/i.test(host)) || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !/^[^/=\0\r\n]+$/.test(database) || !user || !password || [user, password].some(value => /[\0\r\n]/.test(value))
    ) throw new Error();

    return { directory, path: env.PATH, host, port, database, user, password };
  } catch {
    throw new BackupError("Backups require DATABASE_URL to be a direct PostgreSQL TCP URL with a username, password, and database name. Use the documented local connection format without query options.");
  }
}

type BackupConfig = ReturnType<typeof readBackupConfig>;

async function privateDirectory(path: string) {
  const directory = await realpath(path);
  const location = relative(await realpath(repository), directory);
  if (!location || (location !== ".." && !location.startsWith(".." + sep) && !isAbsolute(location))) {
    throw new BackupError("Set BACKUP_DIR outside the application checkout and web root.");
  }
  const stat = await lstat(directory);
  if (!stat.isDirectory() || (stat.mode & 0o7777) !== 0o700 || stat.uid !== process.getuid?.()) {
    throw new BackupError("BACKUP_DIR must be a directory owned by the backup process user with mode 0700.");
  }
  return directory;
}

function runTool(tool: "pg_dump" | "pg_restore", args: string[], env: NodeJS.ProcessEnv, signal: AbortSignal, failure: string) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const child = spawn(tool, args, { env, stdio: "ignore" });
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    let spawnError: NodeJS.ErrnoException | undefined;

    function cancel() {
      child.kill("SIGTERM");
      killTimer = setTimeout(() => child.kill("SIGKILL"), 5_000);
      killTimer.unref();
    }

    signal.addEventListener("abort", cancel, { once: true });
    child.on("error", (error: NodeJS.ErrnoException) => { spawnError = error; });
    child.once("close", code => {
      clearTimeout(killTimer);
      signal.removeEventListener("abort", cancel);
      if (signal.aborted) reject(signal.reason);
      else if (spawnError?.code === "ENOENT" || spawnError?.code === "EACCES") {
        reject(new BackupError("Install the PostgreSQL client tools and ensure " + tool + " is executable on PATH."));
      } else if (spawnError || code !== 0) reject(new BackupError(failure));
      else resolve();
    });
  });
}

async function cleanUp(directory: string, afterPublication: boolean) {
  try {
    const today = officeDate().getTime();
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const day = entry.isFile() ? dailyArchive.exec(entry.name)?.[1] : undefined;
      if (afterPublication && day) {
        const date = new Date(day);
        if (date.getTime() <= today - 30 * millisecondsPerDay && date.toISOString().slice(0, 10) === day) await unlink(path);
      } else if (!afterPublication && entry.isDirectory() && workName.test(entry.name)) {
        if ((await lstat(path)).mtimeMs <= Date.now() - millisecondsPerDay) await rm(path, { recursive: true, force: true });
      }
    }
  } catch {
    console.warn("[backup] Could not finish cleaning the backup directory.");
  }
}

async function archiveExists(path: string) {
  const file = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (!file) return false;
  if (!file.isFile() || file.size === 0 || (file.mode & 0o777) !== 0o600) {
    throw new BackupError("The daily archive path is occupied by an invalid file. Inspect it before running the backup again.");
  }
  return true;
}

async function acquireBackupLock(connection: pg.Client, signal: AbortSignal) {
  try {
    signal.throwIfAborted();
    await connection.connect();
    signal.throwIfAborted();
    const result = await connection.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1::integer, $2::integer) AS locked", backupLock,
    );
    return result.rows[0].locked;
  } catch {
    signal.throwIfAborted();
    throw new BackupError("Could not acquire the PostgreSQL backup lock. Check DATABASE_URL and database availability.");
  }
}

export async function runBackup(config: BackupConfig, trigger: BackupTrigger, shutdown?: AbortSignal): Promise<BackupResult> {
  const lockLost = new AbortController();
  const signal = AbortSignal.any([lockLost.signal, AbortSignal.timeout(30 * 60_000), ...(shutdown ? [shutdown] : [])]);
  signal.throwIfAborted();
  const directory = await privateDirectory(config.directory);
  const filename = trigger.kind === "scheduled"
    ? "wdms-daily-" + trigger.day.toISOString().slice(0, 10) + ".dump"
    : "wdms-manual-" + new Date().toISOString().replaceAll(":", "-") + "-" + randomUUID() + ".dump";
  const archive = join(directory, filename);
  const { host, port, database, user, password } = config;
  const connection = new pg.Client({
    host, port, database, user, password, ssl: false,
    connectionTimeoutMillis: connectionTimeout, query_timeout: connectionTimeout,
  });
  const loseLock = () => lockLost.abort(new BackupError("The PostgreSQL backup lock connection was lost. Check database availability."));
  connection.on("error", loseLock);
  connection.on("end", loseLock);

  let work: string | undefined;
  try {
    const locked = await acquireBackupLock(connection, signal);
    signal.throwIfAborted();
    if (!locked) return { status: "busy" };
    if (trigger.kind === "scheduled" && await archiveExists(archive)) return { status: "exists" };
    await cleanUp(directory, false);

    const toolEnv = { PATH: config.path, LC_ALL: "C" };
    await runTool("pg_dump", ["--version"], toolEnv, signal, "Could not run pg_dump --version.");
    await runTool("pg_restore", ["--version"], toolEnv, signal, "Could not run pg_restore --version.");

    work = await mkdtemp(join(directory, workPrefix));
    const draft = join(work, "archive.dump");
    const passfile = join(work, "pgpass");
    const passwordLine = [host, port, database, user, password].map(value => String(value).replace(/[:\\]/g, "\\$&")).join(":");
    await writeFile(passfile, passwordLine + "\n", { mode: 0o600, flag: "wx" });
    await (await open(draft, "wx", 0o600)).close();
    await runTool("pg_dump", ["--format=custom", "--no-password", "--lock-wait-timeout=30s", "--file", draft], {
      ...toolEnv, PGHOST: host, PGPORT: String(port), PGDATABASE: database, PGUSER: user,
      PGSSLMODE: "disable", PGCONNECT_TIMEOUT: String(connectionTimeout / 1000), PGPASSFILE: passfile,
    }, signal, "pg_dump failed. Check database access, PostgreSQL client compatibility and available disk space.");
    await unlink(passfile);
    const stat = await lstat(draft);
    if (!stat.isFile() || stat.size === 0) throw new BackupError("pg_dump produced an empty or invalid archive.");
    await chmod(draft, 0o600);
    await runTool("pg_restore", ["--list", draft], toolEnv, signal, "pg_restore could not read the backup archive.");

    // Verify the dedicated lock connection before making the completed archive visible.
    await connection.query("SELECT 1").catch(loseLock);
    signal.throwIfAborted();
    await link(draft, archive);
    await cleanUp(directory, true);
    return { status: "created", path: archive, bytes: stat.size };
  } finally {
    try {
      if (work) await rm(work, { recursive: true, force: true });
    } catch {
      console.warn("[backup] Could not remove the private backup work directory.");
    } finally {
      await connection.end();
    }
  }
}
