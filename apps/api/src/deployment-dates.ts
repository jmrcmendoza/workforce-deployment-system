import type { Assignment } from "@wdms/shared";

export const officeTimeZone = "Asia/Manila";
const officeCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: officeTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const millisecondsPerDay = 86_400_000;
export function officeDate(now = new Date()) {
  return new Date(officeCalendar.format(now) + "T00:00:00Z");
}

export function assignmentStatus(
  row: { completedOn: Date | null; start: Date; end: Date },
  today = officeDate(),
): Assignment["status"] {
  if (row.completedOn && row.completedOn < today) return "Completed";
  if (row.start > today) return "Upcoming";
  return row.end < today ? "Expired" : "Active";
}

// Completion records the last occupied day. Both planned and actual end dates are inclusive.
export function outstandingDeployments(today = officeDate()) {
  return {
    OR: [
      { completedOn: null, end: { gte: today } },
      { completedOn: { gte: today } },
    ],
  };
}
