import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
  allGrants,
  initialAdminUsername,
  isGrant,
  resolveGrants,
  roleTemplateLabels,
  staffPasswordEditGrant,
  type Grant,
  type RoleGroup,
  type StaffAccount,
} from "@wdms/shared";
import type { Prisma } from "../generated/prisma/client.ts";
import type { Database } from "./db.ts";
import { hashPassword } from "./session.ts";

export const roleTemplates = {
  administrator: allGrants,
  hr: ["employee.view", "employee.create", "employee.edit"],
} satisfies Record<keyof typeof roleTemplateLabels, readonly Grant[]>;

export function initializeRoleTemplates(db: Prisma.TransactionClient) {
  return db.role.createMany({
    data: Object.entries(roleTemplates).map(([name, grants]) => ({
      name,
      grants: [...grants],
    })),
    skipDuplicates: true,
  });
}

const roleName = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .refine(
    (name) => name !== "." && name !== "..",
    "Use a role name other than . or ..",
  );
const grants = z
  .array(z.string().refine(isGrant, "Unknown grant."))
  .transform(resolveGrants);
export const newRole = z.object({ name: roleName, grants }).strict();
export const roleChanges = z.object({ grants }).strict();

export const accountUsername = z.string().trim().min(1).max(128);
export const accountPassword = z.string().min(12).max(1024);
export const accountPasswordChange = z.object({ password: accountPassword }).strict();
export const newAccount = z
  .object({ username: accountUsername, password: accountPassword, roleName })
  .strict();
export const accountChanges = z
  .object({ roleName: roleName.optional(), active: z.boolean().optional() })
  .strict()
  .refine(
    (data) => data.roleName !== undefined || data.active !== undefined,
    "Provide a role or account status.",
  );

const accountFields = {
  id: true,
  username: true,
  roleName: true,
  active: true,
} as const;

export async function listRoles(db: Database): Promise<RoleGroup[]> {
  const rows = await db.role.findMany({ orderBy: { name: "asc" } });
  return rows.map((role) => ({
    name: role.name,
    grants: resolveGrants(role.grants),
  }));
}

export function updateRole(db: Database, name: string, data: z.output<typeof roleChanges>) {
  const grants = name === "administrator"
    ? resolveGrants([...data.grants, staffPasswordEditGrant])
    : data.grants;
  return db.role.update({ where: { name }, data: { grants } });
}

export function listAccounts(db: Database): Promise<StaffAccount[]> {
  return db.account.findMany({
    select: accountFields,
    orderBy: { username: "asc" },
  });
}

export async function createAccount(
  db: Prisma.TransactionClient,
  input: z.output<typeof newAccount>,
): Promise<StaffAccount> {
  const { password, ...data } = input;
  const passwordHash = await hashPassword(password);
  return db.account.create({
    data: { ...data, passwordHash },
    select: accountFields,
  });
}

export function updateAccount(
  db: Database,
  id: string,
  data: z.output<typeof accountChanges>,
): Promise<StaffAccount> {
  return db.$transaction(async (tx) => {
    if (data.roleName !== undefined || data.active === false) {
      const target = await tx.account.findUniqueOrThrow({ where: { id }, select: { username: true } });
      if (target.username === initialAdminUsername) {
        const message = data.roleName !== undefined
          ? "The built-in admin account’s role cannot be changed."
          : "The built-in admin account cannot be deactivated.";
        throw new HTTPException(409, { message });
      }
    }
    const account = await tx.account.update({
      where: { id },
      data,
      select: accountFields,
    });
    if (data.active === false)
      await tx.session.deleteMany({ where: { accountId: id } });
    return account;
  });
}

export async function updateAccountPassword(db: Database, id: string, password: string) {
  const account = await db.account.findUniqueOrThrow({ where: { id }, select: { username: true } });
  if (account.username === initialAdminUsername) {
    throw new HTTPException(409, { message: "The built-in admin account’s password cannot be changed." });
  }
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    await tx.account.update({ where: { id }, data: { passwordHash }, select: { id: true } });
    await tx.session.deleteMany({ where: { accountId: id } });
  });
}

export async function provisionAccount(
  db: Prisma.TransactionClient,
  input: z.output<typeof newAccount>,
) {
  await initializeRoleTemplates(db);
  if (input.roleName !== "administrator") return createAccount(db, input);

  const passwordHash = await hashPassword(input.password);
  await db.account.createMany({
    data: { username: input.username, roleName: input.roleName, passwordHash },
    skipDuplicates: true,
  });
  const account = await db.account.findUniqueOrThrow({
    where: { username: input.username },
    select: accountFields,
  });
  if (account.roleName !== input.roleName || !account.active) {
    throw new HTTPException(409, {
      message:
        "This username belongs to an account that is inactive or assigned to another role.",
    });
  }
  return account;
}
