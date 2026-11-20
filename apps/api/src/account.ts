import { text } from "node:stream/consumers";
import { allGrants } from "@wdms/shared";
import { connect } from "./db.ts";
import { hashPassword } from "./session.ts";

const [username, role] = process.argv.slice(2);
if (!username?.trim() || username.length > 128 || !["administrator", "hr", "viewer"].includes(role)) {
  throw new Error("Usage: pnpm account <username> <administrator|hr|viewer> (supply password on stdin)");
}
if (process.stdin.isTTY) throw new Error("Pipe the password on stdin to avoid echoing it.");
const password = (await text(process.stdin)).replace(/\r?\n$/, "");
if (password.length < 12 || password.length > 1024) throw new Error("Use a password of 12 to 1024 characters.");
const db = connect();
try {
  const passwordHash = await hashPassword(password);
  const grants = role === "viewer" ? ["employee.view", "partner.view"]
    : allGrants.filter(grant => role === "administrator" || grant !== "monitoring.manage");
  await db.$transaction(async tx => {
    await tx.role.upsert({ where: { name: role }, update: {}, create: {
      name: role, grants,
    } });
    await tx.account.create({ data: { username: username.trim(), roleName: role, passwordHash } });
  });
  console.log("Account created.");
} finally {
  await db.$disconnect();
}
