import { initialAdminUsername } from "@wdms/shared";
import { newAccount, provisionAccount } from "./roles.ts";

const password = process.env.INITIAL_ADMIN_PASSWORD;
if (password !== undefined) {
  const input = newAccount.safeParse({
    username: initialAdminUsername,
    password,
    roleName: "administrator",
  });
  if (!input.success) {
    throw new Error("INITIAL_ADMIN_PASSWORD must be 12 to 1024 characters.");
  }

  const { connect } = await import("./db.ts");
  const db = connect();
  try {
    await db.$transaction((tx) => provisionAccount(tx, input.data));
    console.log("Initial administrator account provisioned.");
  } finally {
    await db.$disconnect();
  }
}
