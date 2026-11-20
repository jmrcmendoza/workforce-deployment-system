export const statuses = ["Active", "Inactive"] as const;
export type EmployeeStatus = typeof statuses[number];

export const employeeGrants = ["employee.view", "employee.create", "employee.edit", "employee.manage", "deployment.view"] as const;
export const partnerGrants = ["partner.view", "partner.create", "partner.edit", "partner.manage"] as const;
export const allGrants = [...employeeGrants, ...partnerGrants] as const;
export type Grant = typeof allGrants[number];
export interface SessionUser { accountId: string; username: string; grants: Grant[] }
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
