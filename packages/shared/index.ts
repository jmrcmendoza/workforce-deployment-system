export const statuses = ["Active", "Inactive"] as const;
export type EmployeeStatus = typeof statuses[number];

export const employeeGrants = ["employee.view", "employee.create", "employee.edit", "employee.manage", "deployment.view"] as const;
export const partnerGrants = ["partner.view", "partner.create", "partner.edit", "partner.manage"] as const;
export const allGrants = [...employeeGrants, ...partnerGrants, "deployment.create", "deployment.edit", "deployment.manage", "monitoring.view", "monitoring.manage"] as const;
export type Grant = typeof allGrants[number];
export interface SessionUser { accountId: string; username: string; grants: Grant[] }

export const reminderKinds = ["expiring", "expired"] as const;
export type ReminderKind = typeof reminderKinds[number];
export const maxReminderLeadDays = 2_147_483_647;
export const reminderReadGrants = ["monitoring.view", "deployment.view", "employee.view", "partner.view"] as const;
export interface ReminderSettings { leadDays: number }
export interface ReminderRow {
  deploymentId: string;
  employeeId: string;
  employeeIdentifier: string;
  employeeName: string;
  partnerId: string;
  partnerName: string;
  end: string;
  daysRemaining: number;
}
export interface ReminderSnapshot {
  checkedAt: string | null;
  officeDate: string | null;
  status: "current" | "stale" | "unavailable";
}
export interface ReminderList extends ReminderSnapshot {
  kind: ReminderKind;
  rows: ReminderRow[];
}
export interface Employee {
  id: string;
  identifier: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: EmployeeStatus;
}
export interface Assignment {
  id: string;
  partner: string;
  start: string;
  end: string;
  completedOn: string | null;
  status: "Upcoming" | "Active" | "Completed" | "Expired";
}

export type PartnerStatus = typeof statuses[number];
export interface Partner {
  id: string;
  name: string;
  status: PartnerStatus;
  contactName: string | null;
  phone: string | null;
  email: string | null;
}
export interface PartnerPlacement {
  id: string;
  employeeId: string;
  identifier: string;
  name: string;
  start: string;
  end: string;
  completedOn: string | null;
  status: Assignment["status"];
}

export const deploymentStatuses = ["Upcoming", "Active", "Completed", "Expired"] as const;
export interface Deployment {
  id: string;
  employeeId: string;
  partnerId: string;
  employee: string;
  partner: string;
  start: string;
  end: string;
  completedOn: string | null;
  notes: string | null;
  status: Assignment["status"];
}
