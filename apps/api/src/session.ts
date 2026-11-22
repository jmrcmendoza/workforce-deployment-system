import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { resolveGrants, type SessionUser } from "@wdms/shared";
import type { Database } from "./db.ts";

const cookie = "wdms_session";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const derive = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password, salt, 64, (err, key) => err ? reject(err) : resolve(key)));

function sessionUser(account: { id: string; username: string; role: { grants: string[] } }): SessionUser {
  return { accountId: account.id, username: account.username, grants: resolveGrants(account.role.grants) };
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + "." + (await derive(password, salt)).toString("hex");
}

export async function signIn(c: Context, db: Database, username: string, password: string) {
  const account = await db.account.findUnique({ where: { username }, select: { id: true, active: true, passwordHash: true } });
  const [salt, hash] = account?.passwordHash.split(".") ?? ["missing", "00".repeat(64)];
  const candidate = await derive(password, salt);
  const invalidCredentials = () => new HTTPException(401, { message: "Invalid username or password." });
  const stored = Buffer.from(hash ?? "", "hex");
  if (!account?.active || stored.length !== candidate.length || !timingSafeEqual(candidate, stored)) throw invalidCredentials();
  const token = randomBytes(32).toString("hex");
  const seconds = 8 * 60 * 60;
  const user = await db.$transaction(async tx => {
    // Serialize session issuance with deactivation and password changes.
    const active = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Account" WHERE id = ${account.id}::uuid AND active FOR SHARE`;
    if (!active.length) throw invalidCredentials();
    const current = await tx.account.findUniqueOrThrow({ where: { id: account.id }, include: { role: true } });
    if (current.passwordHash !== account.passwordHash) throw invalidCredentials();
    await tx.session.create({ data: {
      digest: digest(token), accountId: current.id, expiresAt: new Date(Date.now() + seconds * 1000),
    } });
    return sessionUser(current);
  });
  setCookie(c, cookie, token, { httpOnly: true, sameSite: "Strict", path: "/", maxAge: seconds,
    secure: process.env.COOKIE_SECURE === "true" });
  return user;
}

export async function currentUser(c: Context, db: Database): Promise<SessionUser> {
  const token = getCookie(c, cookie);
  const session = token && await db.session.findUnique({
    where: { digest: digest(token) }, include: { account: { include: { role: true } } },
  });
  if (!session || session.expiresAt <= new Date() || !session.account.active) {
    throw new HTTPException(401, { message: "Sign in to continue." });
  }
  return sessionUser(session.account);
}

export async function signOut(c: Context, db: Database) {
  const token = getCookie(c, cookie);
  if (token) await db.session.deleteMany({ where: { digest: digest(token) } });
  deleteCookie(c, cookie, { path: "/" });
}
