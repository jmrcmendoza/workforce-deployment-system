import { createContext, type Dispatch, type SetStateAction } from "react";
import type { SessionUser } from "@wdms/shared";

export type EmployeeDraft = {
  accountId: string;
  employeeId?: string;
  action: "create" | "edit" | "status";
  fields: Partial<Record<"identifier" | "name" | "phone" | "email" | "status", string>>;
};

export const EmployeeDraftContext = createContext<{
  draft?: EmployeeDraft;
  remember: Dispatch<SetStateAction<EmployeeDraft | undefined>>;
} | null>(null);

export function authorizedDraft(draft: EmployeeDraft | undefined, user: SessionUser) {
  if (!draft || draft.accountId !== user.accountId) return;
  if (draft.action === "create") {
    if (!user.grants.includes("employee.create")) return;
    if (!user.grants.includes("employee.manage")) {
      const { status, ...fields } = draft.fields;
      return { ...draft, fields };
    }
  } else {
    const grant = draft.action === "edit" ? "employee.edit" : "employee.manage";
    if (!user.grants.includes("employee.view") || !user.grants.includes(grant)) return;
  }
  return draft;
}
