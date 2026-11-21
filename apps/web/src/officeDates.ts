const manilaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
});
const monthLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", month: "long", year: "numeric",
});
const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utcDate = (day: string) => new Date(day + "T00:00:00Z");
const isoDay = (date: Date) => date.toISOString().split("T")[0];

export function dateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const date = utcDate(value);
  return Number.isFinite(+date) && isoDay(date) === value;
}

export function parseDateInput(value: string) {
  const text = value.trim();
  if (dateOnly(text)) return text;
  const match = /^(\d{1,2})\s+([a-z]{3}|sept)\s+(\d{4})$/i.exec(text);
  if (!match) return undefined;
  const month = shortMonths.findIndex(month => month.toLowerCase() === match[2].slice(0, 3).toLowerCase()) + 1;
  const day = [match[3], String(month).padStart(2, "0"), match[1].padStart(2, "0")].join("-");
  return dateOnly(day) ? day : undefined;
}

export function officeDay(now = new Date()) {
  return manilaDate.format(now);
}

export function addDays(day: string, count: number) {
  const date = utcDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return isoDay(date);
}

export function previousDay(day: string) {
  return addDays(day, -1);
}

export function addMonths(day: string, count: number) {
  const date = utcDate(day);
  const preferredDay = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + count + 1, 0);
  date.setUTCDate(Math.min(preferredDay, date.getUTCDate()));
  return isoDay(date);
}

export function weekIndex(day: string) {
  return (utcDate(day).getUTCDay() + 6) % 7;
}

export function calendarWeeks(day: string) {
  const first = day.slice(0, 7) + "-01";
  const offset = weekIndex(first);
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, column) => addDays(first, week * 7 + column - offset)),
  );
}

export function limitDay(day: string, min: string, max: string) {
  if (day.startsWith("-")) return min;
  if (day.startsWith("+")) return max;
  return day < min ? min : day > max ? max : day;
}

export function formatDay(day: string) {
  const [year, month, date] = day.split("-");
  return `${date} ${shortMonths[Number(month) - 1]} ${year}`;
}

export function formatMonth(day: string) {
  return monthLabel.format(utcDate(day));
}
