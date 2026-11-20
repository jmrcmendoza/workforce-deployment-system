export const statuses = ["Active", "Inactive"] as const;
export type EmployeeStatus = typeof statuses[number];

export const employeeGrants = ["employee.view", "employee.create", "employee.edit", "employee.manage", "deployment.view"] as const;
export type Grant = typeof employeeGrants[number];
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
