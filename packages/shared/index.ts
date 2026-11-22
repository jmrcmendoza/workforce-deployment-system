export const statuses = ["Active", "Inactive"] as const;
export type EmployeeStatus = typeof statuses[number];

export const initialAdminUsername = "admin";
export const staffPasswordEditGrant = "administration.password.edit";

export const grantCatalogue = {
  Employees: ["employee.view", "employee.create", "employee.edit", "employee.manage"],
  "Business partners": ["partner.view", "partner.create", "partner.edit", "partner.manage"],
  Deployments: ["deployment.view", "deployment.create", "deployment.edit", "deployment.manage"],
  "Contract expiration": ["monitoring.view", "monitoring.manage"],
  Dashboard: ["dashboard.view"],
  Administration: ["administration.manage", staffPasswordEditGrant],
} as const;
export const employeeGrants = [...grantCatalogue.Employees, "deployment.view"] as const;
export const partnerGrants = grantCatalogue["Business partners"];
export const allGrants = Object.values(grantCatalogue).flat();
export type Grant = typeof allGrants[number];
export function isGrant(value: string): value is Grant {
  return allGrants.some(grant => grant === value);
}
export function resolveGrants(values: readonly string[]): Grant[] {
  return allGrants.filter(grant => values.includes(grant));
}
export interface SessionUser { accountId: string; username: string; grants: Grant[] }

export const roleTemplateLabels = {
  administrator: "Administrator",
  hr: "HR",
} as const;
export interface RoleGroup { name: string; grants: Grant[] }
export interface StaffAccount { id: string; username: string; roleName: string; active: boolean }

export interface DashboardSummary {
  asOf: string;
  checkedAt: string | null;
  activeEmployees: number;
  activePartners: number;
  activeDeployments: number;
  unassignedEmployees: number;
  expiring: number | null;
  expired: number | null;
}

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
  summary?: ReminderSettings & { expiring: number | null; expired: number | null };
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
export const deploymentLinkGrants = ["employee.view", "partner.view"] as const;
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
