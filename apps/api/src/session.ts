import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { employeeGrants, type SessionUser } from "@wdms/shared";
import type { Database } from "./db.ts";

const cookie = "wdms_session";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const derive = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password, salt, 64, (err, key) => err ? reject(err) : resolve(key)));

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + "." + (await derive(password, salt)).toString("hex");
}

export async function signIn(c: Context, db: Database, username: string, password: string) {
  const account = await db.account.findUnique({ where: { username }, include: { role: true } });
  const [salt, hash] = account?.passwordHash.split(".") ?? ["missing", "00".repeat(64)];
  const candidate = await derive(password, salt);
  if (!account?.active || !timingSafeEqual(candidate, Buffer.from(hash, "hex"))) {
    throw new HTTPException(401, { message: "Invalid username or password." });
  }
  const token = randomBytes(32).toString("hex");
  const seconds = 8 * 60 * 60;
  await db.session.create({ data: {
    digest: digest(token), accountId: account.id, expiresAt: new Date(Date.now() + seconds * 1000),
  } });
  setCookie(c, cookie, token, { httpOnly: true, sameSite: "Strict", path: "/", maxAge: seconds,
    secure: process.env.COOKIE_SECURE === "true" });
  return { accountId: account.id, username: account.username, grants: employeeGrants.filter(g => account.role.grants.includes(g)) };
}

export async function currentUser(c: Context, db: Database): Promise<SessionUser> {
  const token = getCookie(c, cookie);
  const session = token && await db.session.findUnique({
    where: { digest: digest(token) }, include: { account: { include: { role: true } } },
  });
  if (!session || session.expiresAt <= new Date() || !session.account.active) {
    throw new HTTPException(401, { message: "Sign in to continue." });
  }
  return { accountId: session.account.id, username: session.account.username, grants: employeeGrants.filter(g => session.account.role.grants.includes(g)) };
}

export async function signOut(c: Context, db: Database) {
  const token = getCookie(c, cookie);
  if (token) await db.session.deleteMany({ where: { digest: digest(token) } });
  deleteCookie(c, cookie, { path: "/" });
}
