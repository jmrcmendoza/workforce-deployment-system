import { text } from "node:stream/consumers";
import { connect } from "./db.ts";
import { newAccount, provisionAccount, roleTemplates } from "./roles.ts";

const [username, roleName] = process.argv.slice(2);
if (!username?.trim() || username.length > 128 || !Object.hasOwn(roleTemplates, roleName)) {
  throw new Error("Usage: pnpm account <username> <administrator|hr|viewer|ceo> (supply password on stdin)");
}
if (process.stdin.isTTY) throw new Error("Pipe the password on stdin to avoid echoing it.");
const password = (await text(process.stdin)).replace(/\r?\n$/, "");
const input = newAccount.safeParse({ username, password, roleName });
if (!input.success) throw new Error("Use a password of 12 to 1024 characters.");
const db = connect();
try {
  await provisionAccount(db, input.data);
  console.log("Account provisioned.");
} finally {
  await db.$disconnect();
}
